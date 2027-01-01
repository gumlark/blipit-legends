/**
 * Three days of a season with games that are really played. Which pitchers are tired after a real
 * game decides the next ones, so the season must come out the same however it is played: a day at a
 * time, all at once, stopped on the way, or tried again after a write failed. Everything else about
 * overlapping seasons is in seasonOverlap.integration.test.ts, with made-up games.
 */
import "fake-indexeddb/auto";

import { ENGINE_HISTORY_VERSION } from "@feat/careerStats/storage/gameHistoryStore";
import { LeagueStore } from "@feat/league/storage/leagueStore";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import {
  type DescribedSeason,
  describeSeason,
  expectSameSeason,
  newDevice,
  readRows,
  type SavedRows,
  startSeason,
} from "@test/helpers/wholeSeason";

vi.mock("@storage/db", async (importActual) => ({
  ...(await importActual<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));
vi.mock("@feat/gameplay/engineAdapter", async (importActual) => {
  const actual = await importActual<typeof import("@feat/gameplay/engineAdapter")>();
  const { playedOnce } = await import("@test/helpers/playedOnce");
  return { ...actual, runEngineGameSim: playedOnce(actual.runEngineGameSim) };
});

const DAYS = 3;
const GAMES = DAYS * 4;

let seasonId: string;
let start: SavedRows;

const startAgain = (): Promise<BallgameDb> => newDevice(start);

beforeAll(async () => {
  const db = await newDevice();
  ({ id: seasonId } = await startSeason("overlap"));
  start = await readRows(db);
});

interface PlayedDay {
  saved: SavedRows;
  season: DescribedSeason;
}
const playedDays = new Map<number, Promise<PlayedDay>>();

const playDay = async (day: number): Promise<PlayedDay> => {
  const db = await newDevice(day === 1 ? start : (await through(day - 1)).saved);
  await LeagueStore.simulateNextDay(seasonId);
  return { saved: await readRows(db), season: await describeSeason(db) };
};

/** The season after that many days, played a day at a time. Each day is played once. */
const through = (day: number): Promise<PlayedDay> => {
  if (!playedDays.has(day)) playedDays.set(day, playDay(day));
  return playedDays.get(day)!;
};
const dayByDay = async () => (await through(DAYS)).season;

afterEach(() => vi.restoreAllMocks());

// A day each, so that no single step has to wait for all the real games.
it.each([1, 2, DAYS])("has stat lines from the real games of day %i", async (day) => {
  const { batterGameStats } = (await through(day)).saved;
  expect(batterGameStats.length).toBeGreaterThan(day * (GAMES / DAYS) * 17);
});

it("has pitchers who are tired from real games", async () => {
  const { rows } = await dayByDay();
  const tired = rows.filter(
    (row) => row.startsWith("seasonPlayerState") && row.includes('"pitcherDaysRest":0'),
  );
  // More than the eight starters of the last day.
  expect(tired.length).toBeGreaterThan(8);
});

it("is the same season when it is played ahead at once", async () => {
  const expected = await dayByDay();
  const db = await startAgain();
  const progress: unknown[] = [];
  const onProgress = (step: unknown) => progress.push(step);
  const result = await LeagueStore.playAhead({ seasonId, days: DAYS, onProgress });
  expect(result).toEqual({ gamesSimulated: GAMES });
  expect(progress.at(-1)).toEqual({ played: GAMES, total: GAMES });
  expectSameSeason(await describeSeason(db), expected);
});

it("is the same season when it is stopped during a day and goes on", async () => {
  const expected = await dayByDay();
  const db = await startAgain();
  const stop = new AbortController();
  const { gamesSimulated } = await LeagueStore.playAhead({
    seasonId,
    days: DAYS,
    signal: stop.signal,
    onProgress: ({ played }) => played === 6 && stop.abort(),
  });
  expect(gamesSimulated).toBe(6);
  // The rest of the day it was stopped on counts as the first one.
  await LeagueStore.playAhead({ seasonId, days: DAYS - 1 });
  expectSameSeason(await describeSeason(db), expected);
});

it("is the same season when saving fails after a day and it is tried again", async () => {
  const expected = await dayByDay();
  const db = await startAgain();
  vi.spyOn(db.seasonPlayerState.storageInstance, "bulkWrite").mockRejectedValueOnce(
    new Error("disk full"),
  );
  await expect(LeagueStore.playAhead({ seasonId })).rejects.toThrow("disk full");
  await LeagueStore.playAhead({ seasonId, days: DAYS - 1 });
  expectSameSeason(await describeSeason(db), expected);
});

it("is the same season when every day is asked for at the same moment", async () => {
  const expected = await dayByDay();
  const db = await startAgain();
  const days = await Promise.all(
    Array.from({ length: DAYS }, () => LeagueStore.simulateNextDay(seasonId)),
  );
  expect(days.map(({ gamesSimulated }) => gamesSimulated)).toEqual(Array(DAYS).fill(4));
  for (const run of await db.completedGames.find().exec())
    expect(run.schemaVersion, "session history format").toBe(ENGINE_HISTORY_VERSION);
  expectSameSeason(await describeSeason(db), expected);
});
