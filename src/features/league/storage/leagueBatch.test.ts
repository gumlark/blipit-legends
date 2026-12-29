import "fake-indexeddb/auto";

import { isPlayoffGame } from "@blipit/league";
import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import { createTestDb } from "@test/helpers/db";
import { playMadeUpGame } from "@test/safetyNet/madeUpGame";

import { LeagueStore, type PlayAheadProgress } from "./leagueStore";

vi.mock("@storage/db", async (original) => ({
  ...(await original<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));

// Keep the real schedule, claims, history writes and settlement. Only the games are synthetic.
const play = vi.hoisted(() => vi.fn<(options: HeadlessGameOptions) => Promise<HeadlessGame>>());
vi.mock("@feat/gameplay/engineAdapter", async (original) => ({
  ...(await original<typeof import("@feat/gameplay/engineAdapter")>()),
  runEngineGameSim: play,
}));

let db: BallgameDb;

beforeEach(async () => {
  db = await createTestDb(getRxStorageDexie());
  vi.mocked(getDb).mockResolvedValue(db);
  play.mockImplementation(async (options) => playMadeUpGame(options));
});

afterEach(async () => {
  play.mockReset();
  await db.remove();
});

/** Reopen the same IndexedDB, without copying any rows or keeping RxDB's cached documents. */
async function reload() {
  const name = db.name;
  await db.close();
  db = await createTestDb(getRxStorageDexie(), name);
  vi.mocked(getDb).mockResolvedValue(db);
}

it("persists a week from Day 3 and resumes a stopped batch without replaying a game", async () => {
  const { id: seasonId } = await LeagueStore.quickStart({
    masterSeed: "week-from-day-three",
    dhEnabled: true,
    autogenOptions: { count: 8, theme: "classic", parity: "balanced" },
  });
  const schedule = await LeagueStore.getSeasonGames(seasonId);
  expect(schedule).toHaveLength(56);

  // The store numbers days from zero. A partial day is still the next day to play.
  const checkSaved = async (day: number, count: number) => {
    expect(await LeagueStore.getActiveSeason()).toMatchObject({
      id: seasonId,
      currentGameDay: day,
    });
    const games = (await LeagueStore.getSeasonGames(seasonId)).filter((g) => !isPlayoffGame(g));
    const completed = games.filter((g) => g.status === "completed");
    expect(completed).toHaveLength(count);
    expect(games.filter((g) => g.status === "scheduled")).toHaveLength(56 - count);
    expect(games.every((g) => !g.claimedBy)).toBe(true);
    expect(games.filter((g) => g.gameDay < day && g.status !== "completed")).toEqual([]);
    expect(completed.filter((g) => g.gameDay > day)).toEqual([]);
    const teams = await LeagueStore.getSeasonTeams(seasonId);
    expect(teams).toHaveLength(8);
    for (const { id, wins, losses, ties } of teams) {
      const played = completed.filter(
        (g) => g.homeSeasonTeamId === id || g.awaySeasonTeamId === id,
      );
      expect(wins + losses + ties).toBe(played.length);
    }
    const history = await db.completedGames.find().exec();
    const scores = Object.fromEntries(
      history.map(({ id, homeScore, awayScore }) => [id, [homeScore, awayScore]]),
    );
    expect(history).toHaveLength(count);
    for (const { id, boxscore } of completed) {
      expect(boxscore).toBeTruthy();
      expect(scores[id]).toEqual([boxscore?.homeScore, boxscore?.awayScore]);
    }
    expect(play).toHaveBeenCalledTimes(count);
    return scores;
  };

  await LeagueStore.simulateNextDay(seasonId);
  await LeagueStore.simulateNextDay(seasonId);
  const firstTwo = await checkSaved(2, 8);
  const progress: PlayAheadProgress[] = [];
  const onProgress = (p: PlayAheadProgress) => progress.push(p);
  const week = await LeagueStore.playAhead({ seasonId, days: 7, onProgress });
  expect(week.gamesSimulated).toBe(28);
  expect(progress[0]).toEqual({ played: 0, total: 28 });
  expect(progress.at(-1)).toEqual({ played: 28, total: 28 });
  await reload();
  const throughNine = await checkSaved(9, 36);
  expect(throughNine).toMatchObject(firstTwo);

  // Stop while the sixth game is still running. Finish it and leave two games on Day 11.
  const stop = new AbortController();
  progress.length = 0;
  const stopped = await LeagueStore.playAhead({
    seasonId,
    signal: stop.signal,
    onProgress: (p) => {
      onProgress(p);
      if (p.played === 5) {
        play.mockImplementationOnce(async (options) => {
          stop.abort();
          return playMadeUpGame(options);
        });
      }
    },
  });
  expect(stopped.gamesSimulated).toBe(6);
  expect(progress[0]).toEqual({ played: 0, total: 20 });
  expect(progress.at(-1)).toEqual({ played: 6, total: 20 });
  await reload();
  const partial = await checkSaved(10, 42);
  expect(partial).toMatchObject(throughNine);

  progress.length = 0;
  const resumed = await LeagueStore.playAhead({ seasonId, onProgress });
  expect(resumed.gamesSimulated).toBe(14);
  expect(progress[0]).toEqual({ played: 0, total: 14 });
  expect(progress.at(-1)).toEqual({ played: 14, total: 14 });
  await reload();
  const all = await checkSaved(14, 56);
  expect(all).toMatchObject(partial);
  expect(play.mock.calls.map(([{ setup }]) => setup.seed).sort()).toEqual(
    schedule.map((g) => g.derivedSeed).sort(),
  );
  expect(await LeagueStore.playAhead({ seasonId })).toEqual({ gamesSimulated: 0 });
  expect(await checkSaved(14, 56)).toEqual(all);
});
