import { seasonProblemOf } from "@blipit/league";
import { reportLeagueProblem } from "@feat/league/analytics/leagueReports";
import type { SeasonGameRecord, SeasonRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { readStored, withSeasonLockIfFree } from "@feat/league/utils/seasonLock";

import type { BallgameDb } from "@storage/db";

/** The seasons that this page load has reported. One in order may still break. */
const reported = new Set<string>();

/**
 * Reports a season that can't go on, has no champion or doesn't add up. Once per page load, and
 * after the season was settled. `isSettled` is false if that failed: the season may only be behind
 * its games then. It is left for the next time while games are being played.
 */
export const checkOpenedSeason = (
  db: BallgameDb,
  seasonId: string,
  isSettled: boolean,
): Promise<void> =>
  withSeasonLockIfFree(async () => {
    if (reported.has(seasonId)) return;
    const [[season], games, teams] = await Promise.all([
      readStored<SeasonRecord>(db.seasons, { id: seasonId }),
      readStored<SeasonGameRecord>(db.seasonGames, { seasonId }),
      readStored<SeasonTeamRecord>(db.seasonTeams, { seasonId }),
    ]);
    if (!season) return;
    const problem = seasonProblemOf(season, games, teams);
    if (!problem) return;
    reported.add(seasonId);
    reportLeagueProblem(season, problem, isSettled);
  });
