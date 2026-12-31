import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";

import { loadCareerGames, loadTeamLines } from "./careerGames";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));

type Row = Record<string, unknown>;
const docs = (rows: Row[]) => rows.map((row) => ({ toJSON: () => row }));
const isWanted = (value: unknown, wanted: unknown) =>
  typeof wanted === "object"
    ? (wanted as { $in: unknown[] }).$in.includes(value)
    : value === wanted;

/** A collection of plain rows. CareerStatsPage.integration.test.tsx asks a real database. */
const collectionOf = (rows: Row[]) => ({
  find: ({ selector }: { selector: Row }) => ({
    exec: async () =>
      docs(
        rows.filter((row) => Object.entries(selector).every(([key, v]) => isWanted(row[key], v))),
      ),
  }),
  findByIds: (ids: string[]) => ({
    exec: async () =>
      new Map(docs(rows.filter(({ id }) => ids.includes(id as string))).map((doc, i) => [i, doc])),
  }),
});

const exhibition = (id: string, homeTeamId: string, awayTeamId: string, playedAt: number) => ({
  ...{ id, homeTeamId, awayTeamId, playedAt },
  ...{ homeScore: 3, awayScore: 1, seed: id },
});
const leagueGame = (id: string, seasonId: string, home: string, away: string) => ({
  ...{ id, seasonId, homeSeasonTeamId: home, awaySeasonTeamId: away },
  ...{ status: "completed", gameDay: 0, completedAt: 5, derivedSeed: id },
  boxscore: { homeScore: 2, awayScore: 7 },
});
const line = (id: string, teamId: string) => ({ id, teamId });

const db = {
  completedGames: collectionOf([
    exhibition("game_home", "us", "them", 9),
    exhibition("game_away", "them", "us", 1),
    exhibition("game_other", "them", "others", 2),
  ]),
  seasons: collectionOf([{ id: "s_1" }, { id: "s_other" }]),
  seasonTeams: collectionOf([
    { id: "st_us", seasonId: "s_1", customTeamId: "us" },
    { id: "st_them", seasonId: "s_1", customTeamId: "them" },
    { id: "st_x", seasonId: "s_other", customTeamId: "others" },
  ]),
  seasonGames: collectionOf([
    leagueGame("sg_1", "s_1", "st_them", "st_us"),
    leagueGame("sg_x", "s_other", "st_x", "st_y"),
  ]),
  batterGameStats: collectionOf([line("b1", "us"), line("b2", "them")]),
  pitcherGameStats: collectionOf([line("p1", "them"), line("p2", "us")]),
} as unknown as BallgameDb;

describe("loadCareerGames", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue(db);
  });

  it("finds a team's games at home, away and in its seasons, oldest first", async () => {
    const { gamesOf, seasons, seasonTeams } = await loadCareerGames(["us"]);
    const games = gamesOf.get("us")!;
    expect(games.map(({ id, kind }) => [id, kind])).toEqual([
      ["game_away", "exhibition"],
      ["sg_1", "season"],
      ["game_home", "exhibition"],
    ]);
    expect(games[1]).toMatchObject({ runsFor: 7, runsAgainst: 2 });
    expect(seasons).toEqual([{ id: "s_1" }]);
    expect(seasonTeams.map(({ id }) => id)).toEqual(["st_us"]);
  });

  it("keeps the games of several teams apart, from the database it is given", async () => {
    const { gamesOf } = await loadCareerGames(["us", "others", "new"], db);
    const counts = [...gamesOf].map(([id, games]) => [id, games.length]);
    expect(counts).toEqual([
      ["us", 3],
      ["others", 2],
      ["new", 0],
    ]);
    expect(getDb).not.toHaveBeenCalled();
  });
});

it("loadTeamLines gives every stat line of the team", async () => {
  vi.mocked(getDb).mockResolvedValue(db);
  const { batting, pitching } = await loadTeamLines("us");
  expect([batting, pitching].map((lines) => lines.map(({ id }) => id))).toEqual([["b1"], ["p2"]]);
});
