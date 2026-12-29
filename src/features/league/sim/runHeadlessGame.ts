/**
 * Plays one scheduled season game without a screen, for the games a player skips:
 *   1. Claim it: scheduled → in_progress with a claimedBy token.
 *   2. Build the same setup a watched game gets: locked rosters and rotation starters.
 *   3. Run the same simulation as a watched game using the scheduled game's derivedSeed.
 *   4. Store the players' career stats.
 *   5. Record the result; standings, pitcher rest and the current day follow from it.
 *
 * If the app closes before step 5 the game stays 'in_progress'. The next visit to the league
 * pages resets it to 'scheduled', and playing it again gives the same game and the same stat
 * rows, which are written only once. That is why stats go first: once a game is 'completed'
 * nobody comes back for them.
 */
import {
  ENGINE_HISTORY_VERSION,
  GameHistoryStore,
} from "@feat/careerStats/storage/gameHistoryStore";
import { buildGameStatRows } from "@feat/careerStats/utils/buildGameStatRows";
import type { State } from "@feat/gameplay/context/index";
import type { GameSummary, HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { summarizeGame } from "@feat/gameplay/sim/headless";
import type { SeasonGameRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { isSeasonActive, patchStored } from "@feat/league/utils/seasonLock";
import { applySeasonGameResult } from "@feat/leagues/utils/applySeasonGameResult";
import { buildSeasonGameSetup } from "@feat/leagues/utils/buildSeasonGameSetup";
import { loadSeasonTeamRoster } from "@feat/leagues/utils/loadSeasonTeamRoster";
import { appLog } from "@shared/utils/logger";

import type { BallgameDb } from "@storage/db";
import { getDb } from "@storage/db";
import type { TeamWithRoster } from "@storage/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type HeadlessGameOutcome =
  | { status: "completed"; homeScore: number; awayScore: number }
  | { status: "already_claimed" }
  | { status: "already_complete" }
  | { status: "season_over" }
  | { status: "not_found" };

export interface RunHeadlessGameInput {
  seasonGameId: string;
  /**
   * Per-session claim token — caller generates once per batch with nanoid(12).
   * Written to seasonGames.claimedBy while the game is in_progress.
   * Must be cleared (set to null) on completion.
   */
  claimToken: string;
  /** For a caller that settles the season itself, after several games. */
  settleLater?: boolean;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Seasons from before rosters were locked can hold a team that was deleted since, and an imported
 * team can have too few players. It loses its games 9-0, the official score of a forfeit, so that
 * the other teams can play on.
 */
const forfeitedBy = (side: "home" | "away"): GameSummary => ({
  homeScore: side === "home" ? 0 : 9,
  awayScore: side === "home" ? 9 : 0,
  innings: 9,
  lineScore: [[], []],
  hits: [0, 0],
  pitchers: [[], []],
});

/** The engine needs nine batters. The starting pitcher isn't one of them from the bench. */
const hasNineBatters = ({ roster }: TeamWithRoster, starterIdx: number): boolean => {
  const { lineup, bench = [], pitchers } = roster;
  const hitters = bench.filter(({ id }) => id !== pitchers[starterIdx]?.id);
  return new Set([...lineup, ...hitters].map(({ id }) => id)).size >= 9;
};

/** When the engine can't be loaded this throws, and the game stays on the schedule. */
const playToTheEnd = async (setup: HeadlessGameOptions["setup"]): Promise<State> => {
  const { runEngineGameSim } = await import("@feat/gameplay/engineAdapter");
  return (await runEngineGameSim({ setup })).finalState;
};

/** Nobody comes back for the stats once the game counts, so a failed write is tried again. */
const MAX_STATS_ATTEMPTS = 3;

/**
 * Plays the game and stores everything that comes out of it.
 * @returns The score, or null when the season was abandoned meanwhile and nothing is kept.
 */
async function playAndRecord(
  db: BallgameDb,
  game: SeasonGameRecord,
  homeTeam: SeasonTeamRecord,
  awayTeam: SeasonTeamRecord,
  settleLater: boolean,
): Promise<{ homeScore: number; awayScore: number } | null> {
  const [away, home] = await Promise.all([
    loadSeasonTeamRoster(db, awayTeam),
    loadSeasonTeamRoster(db, homeTeam),
  ]);
  const forfeit = async (side: "home" | "away") => {
    const result = forfeitedBy(side);
    return (await applySeasonGameResult(db, game.id, result, { settleLater })) ? result : null;
  };
  if (!home?.roster.pitchers.length) return forfeit("home");
  if (!away?.roster.pitchers.length) return forfeit("away");
  const setup = await buildSeasonGameSetup(db, game, homeTeam, awayTeam, null);
  const [awayStarter, homeStarter] = setup.playerOverrides.startingPitcherIdx ?? [];
  if (!hasNineBatters(home, homeStarter ?? 0)) return forfeit("home");
  if (!hasNineBatters(away, awayStarter ?? 0)) return forfeit("away");

  const finalState = await playToTheEnd({ ...setup, seed: game.derivedSeed });
  const summary = summarizeGame(finalState);
  const { homeScore, awayScore, innings } = summary;

  if (!(await isSeasonActive(db, game.seasonId))) return null;

  const { statRows, pitcherRows } = buildGameStatRows(finalState, game.id);
  const meta = {
    playedAt: Date.now(),
    seed: game.derivedSeed,
    rngState: null,
    homeTeamId: homeTeam.customTeamId,
    awayTeamId: awayTeam.customTeamId,
    homeScore,
    awayScore,
    innings,
    schemaVersion: ENGINE_HISTORY_VERSION,
  };
  for (let attempt = 1; attempt <= MAX_STATS_ATTEMPTS; attempt++) {
    try {
      await GameHistoryStore.replaceCompletedGame(game.id, meta, statRows, pitcherRows);
      break;
    } catch (err) {
      // The season must not stop because stats could not be written.
      appLog.warn(`[runHeadlessGame] could not store the player stats (try ${attempt}):`, err);
    }
  }

  return (await applySeasonGameResult(db, game.id, summary, { settleLater }))
    ? { homeScore, awayScore }
    : null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs a single scheduled season game headlessly. Call it inside `withSeasonLock`.
 * Returns the outcome — callers should handle all variants.
 */
export async function runHeadlessGame(input: RunHeadlessGameInput): Promise<HeadlessGameOutcome> {
  const { seasonGameId, claimToken, settleLater = false } = input;
  const db = await getDb();
  const gameDoc = await db.seasonGames.findOne({ selector: { id: seasonGameId } }).exec();

  if (!gameDoc) return { status: "not_found" };
  if (gameDoc.status === "completed") return { status: "already_complete" };
  if (gameDoc.status === "in_progress") return { status: "already_claimed" };

  await patchStored(gameDoc, { status: "in_progress", claimedBy: claimToken });
  const release = () => patchStored(gameDoc, { status: "scheduled", claimedBy: null });

  const [homeTeamDoc, awayTeamDoc] = await Promise.all([
    db.seasonTeams.findOne({ selector: { id: gameDoc.homeSeasonTeamId } }).exec(),
    db.seasonTeams.findOne({ selector: { id: gameDoc.awaySeasonTeamId } }).exec(),
  ]);
  if (!homeTeamDoc || !awayTeamDoc) {
    appLog.warn(`[runHeadlessGame] Missing seasonTeam doc for game ${seasonGameId}`);
    await release();
    return { status: "not_found" };
  }

  try {
    const score = await playAndRecord(
      db,
      gameDoc.toJSON() as unknown as SeasonGameRecord,
      homeTeamDoc.toJSON() as unknown as SeasonTeamRecord,
      awayTeamDoc.toJSON() as unknown as SeasonTeamRecord,
      settleLater,
    );
    if (!score) {
      await release();
      return { status: "season_over" };
    }
    return { status: "completed", ...score };
  } catch (err) {
    // Leave the game to be tried again, unless its result was already stored.
    const now = await db.seasonGames.findOne(seasonGameId).exec();
    if (now?.status === "in_progress") await release();
    throw err;
  }
}
