import "fake-indexeddb/auto";

import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";

import { writeSeasonGameProgress } from "../storage/seasonGameProgress";
import { loadHomeLeagues } from "./homeLeagues";

let db: BallgameDb;
beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());
});
afterEach(async () => {
  await db.close();
  localStorage.clear();
});

const addSeason = (id: string, overrides: Record<string, unknown> = {}) =>
  db.seasons.insert({
    id,
    leagueId: `league_${id}`,
    name: `${id} League`,
    seasonNumber: 1,
    status: "active",
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: id,
    rulesetVersion: 1,
    currentGameDay: 0,
    createdAt: 100,
    ...overrides,
  } as never);

const addGame = (seasonId: string, gameDay: number, completedAt: number | null) =>
  db.seasonGames.insert({
    id: `${seasonId}_${gameDay}`,
    seasonId,
    gameDay,
    homeSeasonTeamId: "h",
    awaySeasonTeamId: "a",
    seriesId: "s",
    status: completedAt === null ? "scheduled" : "completed",
    derivedSeed: "x",
    completedAt,
  } as never);

const addTeams = async (seasonId: string) => {
  for (const [id, name] of [
    ["a", "Aces"],
    ["h", "Hawks"],
  ]) {
    await db.seasonTeams.insert({
      id,
      leagueId: `league_${seasonId}`,
      seasonId,
      customTeamId: `ct_${id}`,
      rosterSnapshot: { name, lineup: [], pitchers: [], schemaVersion: 1 },
      wins: 0,
      losses: 0,
      ties: 0,
      runDifferential: 0,
    });
  }
};

const leaveGame = (id: string, state = {}) =>
  writeSeasonGameProgress({
    seed: "x",
    setup: { seasonGameId: id },
    stateSnapshot: { state, rngState: null },
  } as never);

describe("loadHomeLeagues", () => {
  it("finds nothing before the first league", async () => {
    expect(await loadHomeLeagues(db)).toEqual({ inPlay: 0, hasPastSeasons: false, unfinished: [] });
  });

  it("counts each active league against its own schedule", async () => {
    await addSeason("Coast");
    await addSeason("Hill", { seasonLength: "standard", currentGameDay: 1 });
    const { unfinished } = await loadHomeLeagues(db);
    expect(unfinished).toHaveLength(2);
    expect(unfinished).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "Coast", when: "Day 1 of 14" }),
        expect.objectContaining({ id: "Hill", when: "Day 2 of 28" }),
      ]),
    );
  });
  it("knows when each league was played last", async () => {
    await addSeason("Coast", { createdAt: 100, currentGameDay: 2 });
    await addGame("Coast", 1, 900);
    await addGame("Coast", 2, null);
    await addSeason("Hill", { createdAt: 1000 });
    const { inPlay, unfinished } = await loadHomeLeagues(db);
    expect(inPlay).toBe(2);
    expect(unfinished).toEqual([
      {
        id: "Coast",
        kind: "next",
        place: "Coast League",
        when: expect.stringMatching(/^Day 3 of \d+$/),
        status: "Season in play",
        playedAt: 900,
      },
      expect.objectContaining({ id: "Hill", playedAt: 1000 }),
    ]);
  });

  it("names the next game of the player's team", async () => {
    await addSeason("Coast", { currentGameDay: 1, userCustomTeamId: "ct_h" });
    await addTeams("Coast");
    await addGame("Coast", 0, 900);
    await addGame("Coast", 2, null);
    expect((await loadHomeLeagues(db)).unfinished).toEqual([
      expect.objectContaining({ kind: "next", teams: ["Aces", "Hawks"], status: "Up next" }),
    ]);
  });

  it("counts unfinished league games in either save format", async () => {
    await addSeason("Coast", { currentGameDay: 1 });
    await addTeams("Coast");
    await addGame("Coast", 1, null);
    await db.engineGames.insert({
      id: "Coast_1",
      seasonGameId: "Coast_1",
      status: "live",
      updated: 950,
      format: 1,
      body: { game: {}, app: {} },
    } as never);
    const [game] = (await loadHomeLeagues(db)).unfinished;
    expect(game).toMatchObject({ id: "Coast_1", kind: "game", status: "In progress" });
    expect(game.playedAt).toBe(950);
  });

  it("leads to the league, without a made-up matchup, when records are incomplete", async () => {
    await addSeason("Coast");
    await addGame("Coast", 0, null);
    leaveGame("Coast_0");
    expect((await loadHomeLeagues(db)).unfinished).toEqual([
      expect.objectContaining({ id: "Coast", kind: "next", status: "Season in play" }),
    ]);
  });

  it("doesn't offer a game that is over but not counted yet as the next one", async () => {
    await addSeason("Coast");
    await addTeams("Coast");
    await addGame("Coast", 0, null);
    leaveGame("Coast_0", { gameOver: true });
    const [league] = (await loadHomeLeagues(db)).unfinished;
    expect(league).toMatchObject({ kind: "next", status: "Season in play" });
    expect(league.teams).toBeUndefined();
  });

  it("uses locked team names and leaves completed games off the list", async () => {
    await addSeason("Coast", { currentGameDay: 1 });
    await addTeams("Coast");
    for (const day of [0, 1]) {
      await addGame("Coast", day, day === 0 ? 900 : null);
      leaveGame(`Coast_${day}`, { inning: 5, score: [2, 1] });
    }
    expect((await loadHomeLeagues(db)).unfinished).toEqual([
      {
        id: "Coast_1",
        kind: "game",
        place: "Coast League",
        when: expect.stringMatching(/^Day 2 of/),
        teams: ["Aces", "Hawks"],
        score: [2, 1],
        status: "Inning 5",
        playedAt: expect.any(Number),
        current: true,
      },
    ]);
  });

  it("offers the next season until it begins, and none after an abandoned first one", async () => {
    await addSeason("Coast", { status: "complete", completedAt: 700, championTeamId: "h" });
    await addTeams("Coast");
    await addSeason("Hill", { status: "abandoned" });
    expect(await loadHomeLeagues(db)).toEqual({
      inPlay: 0,
      hasPastSeasons: true,
      unfinished: [
        {
          id: "Coast",
          kind: "season",
          place: "Coast League",
          when: "Season 1 is over",
          status: "Champions: Hawks",
          playedAt: 700,
        },
      ],
    });
    const line = { firstSeasonId: "Coast", number: 2 };
    await addSeason("Coast2", { featureFlags: { line } });
    const { unfinished } = await loadHomeLeagues(db);
    expect(unfinished.map(({ id, kind }) => [id, kind])).toEqual([["Coast2", "next"]]);
  });
});
