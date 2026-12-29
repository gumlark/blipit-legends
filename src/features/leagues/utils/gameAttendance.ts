import {
  deriveStandings,
  fnv1a,
  getTotalGameDays,
  playoffGameOf,
  type SeasonGameRecord,
  type SeasonRecord,
  type SeasonTeamRecord,
  type TeamStandingRow,
} from "@blipit/league";
import type { Attendance } from "@blipit/scene3d/renderer/types";

import { seasonTeamPlayers } from "./seasonTeam";

interface Matchup {
  game: SeasonGameRecord;
  away: SeasonTeamRecord;
  home: SeasonTeamRecord;
  season: Pick<SeasonRecord, "rulesetVersion" | "preset" | "seasonLength">;
}

/** From 0 for a team that loses nearly always to 1. Everyone starts with eight games of .500
 * baseball, so one early loss doesn't empty the park. */
const formOf = (team: SeasonTeamRecord, table: TeamStandingRow[]): number => {
  const { wins, losses, ties } = table.find(({ seasonTeamId }) => seasonTeamId === team.id)!;
  return (wins + ties / 2 + 4) / (wins + losses + ties + 8);
};

/** Interest before the game. Use only the locked roster, including on an older season
 * whose club was edited or deleted. A missing rating means an average player. */
const appeal = (team: SeasonTeamRecord, table: TeamStandingRow[]): number => {
  const skills = seasonTeamPlayers(team)
    .flatMap(({ batting, pitching }) =>
      batting
        ? [batting.contact, batting.power, batting.speed]
        : pitching
          ? [pitching.velocity, pitching.control, pitching.movement]
          : [],
    )
    .filter(Number.isFinite);
  const rating = skills.length ? skills.reduce((sum, n) => sum + n, 0) / skills.length : 50;
  const quality = Math.min(1, Math.max(0, (rating - 35) / 30));
  return 0.35 * quality + 0.65 * formOf(team, table);
};

/** 0 for a team that loses too much to matter, 1 for a strong one. Judged by its own record:
 * the caller reads only the two teams' games, so the gap to first place isn't known. */
const strengthOfRecord = (team: SeasonTeamRecord, table: TeamStandingRow[]): number =>
  Math.min(1, Math.max(0, (formOf(team, table) - 0.42) / 0.16));

/**
 * What the day itself adds, from 0 to 1. The first home game is an event. After that the
 * pull of the pennant race grows with every day, but only for teams that win enough.
 */
const occasion = (
  { game, away, home, season }: Matchup,
  prior: readonly SeasonGameRecord[],
  table: TeamStandingRow[],
): number => {
  // Both teams played on every earlier day, so without results they couldn't be read.
  if (game.gameDay > 0 && prior.length === 0) return 0;
  if (!prior.some((g) => g.homeSeasonTeamId === home.id)) return 1;
  // Every team plays every day, so its number of games is also the number of days.
  const lastDay = getTotalGameDays(season.preset, season.seasonLength) - 1;
  const progress = Math.min(1, game.gameDay / lastDay);
  return progress * (0.7 * strengthOfRecord(home, table) + 0.3 * strengthOfRecord(away, table));
};

/** A presentation snapshot for an entire game, including its replays. No live or
 * future results, postseason series scores or simulation random draws enter it. */
export const gameAttendance = (
  matchup: Matchup,
  games: readonly SeasonGameRecord[],
): Attendance => {
  const { game, away, home, season } = matchup;
  // The standings on disk may now be ahead of this game. Include opponents in the
  // table so each club's games against the rest of the league count as well.
  const prior = games.filter(
    (g) => g.seasonId === game.seasonId && g.gameDay < game.gameDay && g.status === "completed",
  );
  const ids = new Set([away.id, home.id]);
  for (const g of prior) {
    ids.add(g.homeSeasonTeamId);
    ids.add(g.awaySeasonTeamId);
  }
  const table = deriveStandings(prior, [...ids], season.rulesetVersion);
  const seed = Number.parseInt(fnv1a(game.derivedSeed + "|attendance"), 16);
  const draw = 0.6 * appeal(home, table) + 0.3 * appeal(away, table) + 0.1 * (seed / 2 ** 32);
  const round = playoffGameOf(game)?.round;
  // Each postseason stage draws a bigger crowd, up to nearly every seat in the park.
  if (round === "final") return { seed, share: 0.97 + 0.03 * draw };
  if (round === "east-final" || round === "west-final") return { seed, share: 0.94 + 0.03 * draw };
  if (round) return { seed, share: 0.9 + 0.04 * draw };
  // Two average clubs fill about two seats in three, close to the big leagues: 29,386 a game in 2025
  // (https://billsportsmaps.com/?p=57740), in parks of about 40,000. A bad club can draw a
  // third, and a good one nearly sells out.
  const share = 0.05 + 1.2 * draw + 0.1 * occasion(matchup, prior, table);
  return { seed, share: Math.min(0.89, Math.max(0.35, share)) };
};
