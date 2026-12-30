import type { SeasonGameRecord } from "@feat/league/storage/types";
import { isSeasonActive } from "@feat/league/utils/seasonLock";
import { settleSeason } from "@feat/league/utils/settleSeason";
import { appLog } from "@shared/utils/logger";
import { nanoid } from "nanoid";

import type { BallgameDb } from "@storage/db";

import { type HeadlessGameOutcome, runHeadlessGame } from "./runHeadlessGame";
import { gamesSideBySide } from "./skippedGameWorker";

export interface PlayDayOptions {
  seasonId: string;
  gameDay: number;
  /** Aborting it stops after the games that are being played. */
  signal?: AbortSignal;
  onGamePlayed?: () => void;
}

export interface PlayDayResult {
  gamesSimulated: number;
  /** True when the season has no games left. */
  seasonComplete: boolean;
}

export interface PlayGamesOptions {
  seasonId: string;
  /** Games of one day. */
  ids: readonly string[];
  /** Aborting it stops after the games that are being played. */
  signal?: AbortSignal;
  onOutcome: (outcome: HeadlessGameOutcome, id: string) => void;
}

/**
 * Plays games of one day, a few side by side where the device has room for it, and settles the
 * season. Call it inside `withSeasonLock`.
 *
 * The season is settled once, after the last game, and not after each one: no team plays twice
 * on a day, so none of these games needs what another one changes. It is settled also when
 * the day is cut short. If the app closes first, opening the season does it.
 *
 * @returns Whether the season has no games left.
 */
export async function playGames(
  db: BallgameDb,
  { seasonId, ids, signal, onOutcome }: PlayGamesOptions,
): Promise<boolean> {
  const claimToken = nanoid(12);
  const left = [...ids];
  const failures: unknown[] = [];
  /** Plays one game after the other, until none is left that hasn't begun. */
  const playOn = async () => {
    for (let id = left.shift(); id !== undefined; id = left.shift()) {
      // The season can be abandoned from another page while this is still running.
      if (failures.length || signal?.aborted || !(await isSeasonActive(db, seasonId))) return;
      onOutcome(await runHeadlessGame({ seasonGameId: id, claimToken, settleLater: true }), id);
    }
  };
  // All of them end before the season is settled, also when one fails.
  await Promise.all(
    Array.from({ length: gamesSideBySide() }, () =>
      playOn().catch((err: unknown) => failures.push(err)),
    ),
  );
  if (failures.length) {
    // The games that were played count. If that fails too, the first problem is the one to tell.
    await settleSeason(db, seasonId).catch((settleErr: unknown) =>
      appLog.warn("[playGames] could not settle the season:", settleErr),
    );
    throw failures[0];
  }
  return settleSeason(db, seasonId);
}

/** Plays the games left on one day of a season. Call it inside `withSeasonLock`. */
export async function playDay(
  db: BallgameDb,
  { seasonId, gameDay, signal, onGamePlayed }: PlayDayOptions,
): Promise<PlayDayResult> {
  const pending = await db.seasonGames
    .find({ selector: { seasonId, gameDay, status: { $in: ["scheduled", "in_progress"] } } })
    .exec();
  // The same order as in advanceToUserGame.
  const ids = pending.map(({ id }: SeasonGameRecord) => id).sort((a, b) => a.localeCompare(b));
  let gamesSimulated = 0;
  const onOutcome = ({ status }: HeadlessGameOutcome) => {
    if (status !== "completed") return;
    gamesSimulated++;
    onGamePlayed?.();
  };
  const seasonComplete = await playGames(db, { seasonId, ids, signal, onOutcome });
  return { gamesSimulated, seasonComplete };
}
