import {
  deriveStandings,
  fnv1a,
  playoffGameOf,
  type SeasonGameRecord,
  type SeasonTeamRecord,
  type TeamStandingRow,
} from "@blipit/league";
import type { Attendance } from "@blipit/scene3d/renderer/types";

import { seasonTeamPlayers } from "./seasonTeam";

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
  const record = table.find(({ seasonTeamId }) => seasonTeamId === team.id)!;
  const { wins, losses, ties } = record;
  // Start with eight games of .500 baseball so one early loss doesn't empty the park.
  const form = (wins + ties / 2 + 4) / (wins + losses + ties + 8);
  return 0.35 * quality + 0.65 * form;
};

/** A presentation snapshot for an entire game, including its replays. No live or
 * future results, postseason series scores or simulation random draws enter it. */
export const gameAttendance = (
  {
    game,
    away,
    home,
    season,
  }: {
    game: SeasonGameRecord;
    away: SeasonTeamRecord;
    home: SeasonTeamRecord;
    season: { rulesetVersion: number };
  },
  games: readonly SeasonGameRecord[],
): Attendance => {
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
  if (round === "east-final" || round === "west-final") return { seed, share: 0.91 + 0.05 * draw };
  if (round) return { seed, share: 0.85 + 0.05 * draw };
  return { seed, share: 0.45 + 0.39 * draw };
};
