import { finalScoreOf } from "./finalScore";
import { isPlayoffGame } from "./playoffGames";
import { finalSeriesOf, hasPlayoffs } from "./playoffs";
import { isSeasonOver } from "./seasonValues";
import { countRecords } from "./standings";
import type { SeasonGameRecord, SeasonRecord, SeasonTeamRecord } from "./types";

/**
 * What can be wrong with a season, worst first. `no_games`: it has none at all. `stuck`: it goes
 * on, but no game of its day can be played. `unfinished`: it is over, but games are left.
 * `no_champion`: it is over and no team of it won, or not the one that won the final. `standings`: the records of the teams aren't what its finished games add up to.
 */
export type SeasonProblem = "no_games" | "stuck" | "unfinished" | "no_champion" | "standings";

type CheckedSeason = Pick<
  SeasonRecord,
  "status" | "currentGameDay" | "championTeamId" | "playoffFormat"
>;
type CheckedTeam = Pick<SeasonTeamRecord, "id" | "wins" | "losses" | "ties" | "runDifferential">;

const isStuck = (
  season: CheckedSeason,
  games: SeasonGameRecord[],
  teams: CheckedTeam[],
): boolean => {
  if (isSeasonOver(games, season)) return true;
  const left = games.filter(({ status }) => status !== "completed");
  if (Math.min(...left.map(({ gameDay }) => gameDay)) !== season.currentGameDay) return true;
  // A game can't be played without both teams.
  const ids = new Set(teams.map(({ id }) => id));
  return !left.every((game) => ids.has(game.homeSeasonTeamId) && ids.has(game.awaySeasonTeamId));
};

const hasChampion = (
  season: CheckedSeason,
  games: SeasonGameRecord[],
  teams: CheckedTeam[],
): boolean =>
  teams.some(({ id }) => id === season.championTeamId) &&
  (!hasPlayoffs(season) || finalSeriesOf(games, season)?.winner === season.championTeamId);

const addsUp = (games: SeasonGameRecord[], teams: CheckedTeam[]): boolean => {
  const ids = new Set(teams.map(({ id }) => id));
  const completed = games.filter((game) => game.status === "completed" && !isPlayoffGame(game));
  // The standings leave these out without a word.
  const isCounted = (game: SeasonGameRecord) =>
    finalScoreOf(game) && ids.has(game.homeSeasonTeamId) && ids.has(game.awaySeasonTeamId);
  if (!completed.every(isCounted)) return false;
  const records = new Map(countRecords(completed, [...ids]).map((row) => [row.seasonTeamId, row]));
  return teams.every((team) => {
    const row = records.get(team.id)!;
    return (["wins", "losses", "ties", "runDifferential"] as const).every(
      (key) => row[key] === team[key],
    );
  });
};

/**
 * The worst thing that is wrong with a season, or null. Settle it first: a season that the app was
 * closed on is behind its games, which is no fault. One that was given up has nothing to be right.
 */
export function seasonProblemOf(
  season: CheckedSeason,
  games: SeasonGameRecord[],
  teams: CheckedTeam[],
): SeasonProblem | null {
  if (season.status === "abandoned") return null;
  if (games.length === 0) return "no_games";
  if (season.status === "active" && isStuck(season, games, teams)) return "stuck";
  if (season.status === "complete" && !isSeasonOver(games, season)) return "unfinished";
  if (season.status === "complete" && !hasChampion(season, games, teams)) return "no_champion";
  return addsUp(games, teams) ? null : "standings";
}
