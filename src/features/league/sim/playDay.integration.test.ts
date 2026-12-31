import "fake-indexeddb/auto";

import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";

import { playDay } from "./playDay";
import { runHeadlessGame } from "./runHeadlessGame";

const settled = vi.hoisted(() => vi.fn(async () => false));
vi.mock("./runHeadlessGame", () => ({ runHeadlessGame: vi.fn() }));
vi.mock("./skippedGameWorker", () => ({ gamesSideBySide: () => 2 }));
vi.mock("@feat/league/utils/settleSeason", () => ({ settleSeason: settled }));

const DAY = { seasonId: "s_1", gameDay: 0 };
const GAMES = ["sg_1", "sg_2", "sg_3", "sg_4"];
let db: BallgameDb;
/** The games that are being played, and how to end each. */
let going: Map<string, { ends: () => void; breaks: (error: Error) => void }>;

beforeEach(async () => {
  settled.mockClear();
  vi.mocked(runHeadlessGame).mockClear();
  going = new Map();
  vi.mocked(runHeadlessGame).mockImplementation(({ seasonGameId }) =>
    new Promise<void>((ends, breaks) => going.set(seasonGameId, { ends, breaks })).then(() => {
      going.delete(seasonGameId);
      return { status: "completed", homeScore: 1, awayScore: 0 } as const;
    }),
  );
  db = await createTestDb(getRxStorageMemory());
  await db.seasons.insert({
    id: "s_1",
    name: "Day",
    status: "active",
    createdAt: 1,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "day",
    leagues: [],
    currentGameDay: 0,
    rulesetVersion: 1,
  });
  await db.seasonGames.bulkInsert(
    GAMES.map((id) => ({
      id,
      seasonId: "s_1",
      gameDay: 0,
      homeSeasonTeamId: `${id}_home`,
      awaySeasonTeamId: `${id}_away`,
      seriesId: "ser",
      status: "scheduled",
      boxscore: null,
      derivedSeed: id,
      completedAt: null,
      claimedBy: null,
    })),
  );
});
afterEach(() => db.close());

const isPlaying = (...ids: string[]) =>
  vi.waitFor(() => expect([...going.keys()].sort()).toEqual(ids));

it("plays two games at once, and settles the season once, after the last", async () => {
  const onGamePlayed = vi.fn();
  const day = playDay(db, { ...DAY, onGamePlayed });
  await isPlaying("sg_1", "sg_2");
  going.get("sg_2")!.ends();
  await isPlaying("sg_1", "sg_3");
  going.get("sg_3")!.ends();
  await isPlaying("sg_1", "sg_4");
  going.get("sg_4")!.ends();
  await isPlaying("sg_1");
  expect(onGamePlayed).toHaveBeenCalledTimes(3);
  expect(settled).not.toHaveBeenCalled();
  going.get("sg_1")!.ends();
  expect(await day).toEqual({ gamesSimulated: 4, seasonComplete: false });
  expect(settled).toHaveBeenCalledOnce();
});

it("begins no more games once it is stopped, and counts the ones that were going", async () => {
  const stop = new AbortController();
  const day = playDay(db, { ...DAY, signal: stop.signal });
  await isPlaying("sg_1", "sg_2");
  stop.abort();
  for (const { ends } of going.values()) ends();
  expect(await day).toMatchObject({ gamesSimulated: 2 });
  expect(runHeadlessGame).toHaveBeenCalledTimes(2);
});

it("waits for the other game when one fails, and then tells the first problem", async () => {
  const day = playDay(db, DAY);
  const told = vi.fn();
  day.catch(told);
  await isPlaying("sg_1", "sg_2");
  going.get("sg_1")!.breaks(new Error("the first one"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(told).not.toHaveBeenCalled();
  expect(settled).not.toHaveBeenCalled();
  going.get("sg_2")!.ends();
  await expect(day).rejects.toThrow("the first one");
  expect(settled).toHaveBeenCalledOnce();
  expect(runHeadlessGame).toHaveBeenCalledTimes(2);
});
