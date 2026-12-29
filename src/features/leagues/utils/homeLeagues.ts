import { nextInLine, seasonLineOf, seasonsOfSameLeague } from "@blipit/league";
import type { SeasonGameRecord, SeasonRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import {
  keptSeasonGameTimes,
  lastSeasonGameId,
  readSeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";
import { readLeftGame } from "@feat/saves/storage/leftGame";

import type { BallgameDb } from "@storage/db";

import { seasonProgressOf } from "./seasonProgress";
import { seasonTeamName } from "./seasonTeam";

/** Something the player can go on with from the home page. */
export interface Unfinished {
  /** Of the game, or of the season when there is no game being played. */
  id: string;
  /** A game that was left, a league's next game, or a league whose next season can start. */
  kind: "exhibition" | "game" | "next" | "season";
  /** The name of the league, or "Exhibition". */
  place: string;
  /** Such as "Day 5 of 14" or "The final". */
  when?: string;
  /** The names, away first. */
  teams?: readonly [string, string];
  score?: readonly [number, number];
  /** Such as "Inning 5" or "Up next". */
  status: string;
  playedAt: number;
  /** Whether Resume goes on with it. */
  current?: boolean;
}

export interface HomeLeagues {
  /** How many leagues have a season being played. */
  inPlay: number;
  /** Whether a season was finished or abandoned, so that there is something to look back at. */
  hasPastSeasons: boolean;
  /** At most one for each league, or each of its games that was left. */
  unfinished: Unfinished[];
}

/** A season with what the home page says about it, before the teams have their names. */
type Found = Omit<Unfinished, "teams" | "score"> & {
  seasonId: string;
  /** The ids of the season teams, away first. */
  teamIds?: readonly [string, string];
  score?: readonly [number, number];
};

const teamIdsOf = (game: SeasonGameRecord) =>
  [game.awaySeasonTeamId, game.homeSeasonTeamId] as const;

/** What there is to go on with in a season that is being played. */
const unfinishedIn = async (
  db: BallgameDb,
  season: SeasonRecord,
  keptTimes: ReadonlyMap<string, number>,
): Promise<Found[]> => {
  const { id: seasonId, currentGameDay, userCustomTeamId } = season;
  // The last result is from the day being played or the one before: no need to read them all.
  const docs = await db.seasonGames
    .find({ selector: { seasonId, gameDay: { $gte: currentGameDay - 1 } } })
    .exec();
  const games = docs.map((doc) => doc.toJSON() as unknown as SeasonGameRecord);
  const { day, totalDays, playoffs } = seasonProgressOf(season);
  const shared = { seasonId, place: season.name, when: playoffs ?? `Day ${day} of ${totalDays}` };

  /** The app closed before their results were counted. That happens when the league opens. */
  const over = new Set<string>();
  const left = games.flatMap((game): Found[] => {
    if (game.status === "completed" || game.gameDay > currentGameDay || !keptTimes.has(game.id))
      return [];
    const state = readSeasonGameProgress(game.id)?.stateSnapshot.state;
    if (state?.gameOver) {
      over.add(game.id);
      return [];
    }
    return [
      {
        ...shared,
        id: game.id,
        kind: "game",
        teamIds: teamIdsOf(game),
        score: state?.score,
        status: state?.inning ? `Inning ${state.inning}` : "In progress",
        playedAt: keptTimes.get(game.id) ?? 0,
      },
    ];
  });
  if (left.length) return left;

  const managed = userCustomTeamId
    ? await db.seasonTeams
        .findOne({ selector: { seasonId, customTeamId: userCustomTeamId } })
        .exec()
    : null;
  const next = games
    .filter(({ id, status }) => status !== "completed" && !over.has(id))
    .filter((game) => teamIdsOf(game).includes(managed?.id ?? ""))
    .sort((a, b) => a.gameDay - b.gameDay || a.id.localeCompare(b.id))[0];
  return [
    {
      ...shared,
      id: seasonId,
      kind: "next",
      teamIds: next && teamIdsOf(next),
      status: next ? "Up next" : "Season in play",
      playedAt: Math.max(season.createdAt, ...games.map(({ completedAt }) => completedAt ?? 0)),
    },
  ];
};

/** The leagues that finished a season and haven't started the next one. */
const betweenSeasons = (seasons: SeasonRecord[]): SeasonRecord[] => {
  const last = seasons.flatMap((season) => nextInLine(season, seasons)?.after ?? []);
  return [...new Set(last)].filter((season) =>
    seasonsOfSameLeague(season, seasons).every(({ status }) => status !== "active"),
  );
};

/** What the home page says about the player's leagues. */
export const loadHomeLeagues = async (db: BallgameDb): Promise<HomeLeagues> => {
  const docs = await db.seasons.find().exec();
  const seasons = docs.map((doc) => doc.toJSON() as unknown as SeasonRecord);
  const active = seasons.filter(({ status }) => status === "active");
  const keptTimes = await keptSeasonGameTimes(db);
  const currentId = readLeftGame() ? null : lastSeasonGameId();

  const found = await Promise.all(active.map((season) => unfinishedIn(db, season, keptTimes)));
  const finished = betweenSeasons(seasons);
  const teamIds = found.flat().flatMap((item) => item.teamIds ?? []);
  const champions = finished.flatMap(({ championTeamId }) => championTeamId ?? []);
  // A single lookup, only when there are teams to name. Use the locked season names.
  const teams =
    teamIds.length || champions.length
      ? await db.seasonTeams.findByIds([...teamIds, ...champions]).exec()
      : null;
  const name = (id: string) => {
    const team = teams?.get(id)?.toJSON() as SeasonTeamRecord | undefined;
    return team?.rosterSnapshot ? seasonTeamName(team) : undefined;
  };

  const unfinished = [
    ...found.flat().map(({ teamIds: ids, seasonId, score, ...item }): Unfinished => {
      const away = ids && name(ids[0]);
      const home = ids && name(ids[1]);
      const isNamed = away !== undefined && home !== undefined;
      // Incomplete records have no team names. Don't invent a matchup, but lead to the league.
      if (!isNamed) return { ...item, id: seasonId, kind: "next", status: "Season in play" };
      return {
        ...item,
        teams: [away, home],
        ...(score && { score }),
        ...(item.id === currentId && { current: true }),
      };
    }),
    ...finished.map((season): Unfinished => {
      const champion = season.championTeamId && name(season.championTeamId);
      return {
        id: season.id,
        kind: "season",
        place: season.name,
        when: `Season ${seasonLineOf(season).number} is over`,
        status: champion ? `Champions: ${champion}` : "Ready for the next season",
        playedAt: season.completedAt ?? season.createdAt,
      };
    }),
  ];
  return {
    inPlay: active.length,
    hasPastSeasons: seasons.length > active.length,
    // Several games without names all lead to the one league.
    unfinished: [...new Map(unfinished.map((item) => [item.id, item])).values()],
  };
};
