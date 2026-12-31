import "fake-indexeddb/auto";

import type { HeadlessGameOptions } from "@feat/gameplay/sim/headless";
import { LeagueStore } from "@feat/league/storage/leagueStore";
import { decodeFile, encodeFile } from "@gumlark/blipit-saves";
import { Dexie } from "dexie";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { _resetDbSingletonForTests, getDb } from "@storage/db";
import { databaseName, directory } from "@storage/progressProfile";
import { describeSeason, expectSameSeason, startSeason } from "@test/helpers/wholeSeason";
import { playMadeUpGame } from "@test/safetyNet/madeUpGame";

import { backupFile, restore, reviewFile } from "./portable";

// The database and the files are real, and so are the first games after a restore.
const play = vi.hoisted(() => ({ real: false, setups: [] as string[] }));
vi.mock("@feat/gameplay/engineAdapter", async (original) => {
  const actual = await original<typeof import("@feat/gameplay/engineAdapter")>();
  const { playedOnce } = await import("@test/helpers/playedOnce");
  const playForReal = playedOnce(actual.runEngineGameSim);
  const runEngineGameSim = async (options: HeadlessGameOptions) => {
    play.setups.push(JSON.stringify(options));
    return play.real ? playForReal(options) : playMadeUpGame(options);
  };
  return { ...actual, runEngineGameSim };
});

const stamp = { game: "legends", kind: "progress", schemaVersion: 1 } as const;

/** jsdom has no locks. The browser tests cover a second tab that holds this one. */
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (_: string, ...rest: unknown[]) =>
      (rest.at(-1) as (lock: object) => unknown)({}),
  },
});

const clearDevice = async () => {
  await _resetDbSingletonForTests();
  for (const { name } of await indexedDB.databases()) await Dexie.delete(name!);
  localStorage.clear();
  sessionStorage.clear();
};
const buffer = (file: Uint8Array) => new Uint8Array(file).buffer;
const describeNow = async () => describeSeason(await getDb());

beforeEach(async () => {
  await clearDevice();
});
afterEach(async () => {
  play.real = false;
  vi.restoreAllMocks();
  await clearDevice();
});

it("ends a season the same after a backup, an empty device and a restore", async () => {
  const { id: seasonId } = await startSeason("moved-in-the-middle");
  await LeagueStore.playAhead({ seasonId, days: 12 });
  // In the middle of a day, with starters who have to rest.
  const next = (await LeagueStore.getSeasonGames(seasonId)).find((g) => g.status === "scheduled")!;
  await LeagueStore.simulateGame(seasonId, next.id);
  await _resetDbSingletonForTests();
  const file = await backupFile();
  const middle = await describeNow();
  expect(middle.champion).toBeNull();

  const finish = async () => {
    play.setups = [];
    // The rest of the day. Its real relievers are tired on the next one.
    play.real = true;
    await LeagueStore.playAhead({ seasonId, days: 1 });
    play.real = false;
    await LeagueStore.playAhead({ seasonId });
    await LeagueStore.simulatePlayoffs({ seasonId });
    // What the engine is given for each game, which a made-up game hardly looks at.
    return { season: await describeNow(), setups: play.setups };
  };
  const neverMoved = await finish();
  expect(neverMoved.season.champion).not.toBeNull();
  expect(neverMoved.setups.length).toBeGreaterThan(7);
  const lines = neverMoved.season.rows.filter((row) => row.startsWith("batterGameStats"));
  expect(lines.length, "stat lines of three real games").toBeGreaterThan(3 * 17);

  await clearDevice();
  expect(await (await getDb()).seasons.find().exec()).toEqual([]);
  await _resetDbSingletonForTests();
  const name = await restore(await reviewFile(buffer(file)));
  expect(databaseName()).toBe(name);
  expectSameSeason(await describeNow(), middle);
  const moved = await finish();
  expectSameSeason(moved.season, neverMoved.season);
  expect(moved.setups).toEqual(neverMoved.setups);
}, 60_000);

/** A season under way, a file of it, and then a day more, so the two differ. */
async function playOnAfterBackup() {
  const { id: seasonId } = await startSeason("kept-as-it-was");
  await LeagueStore.simulateNextDay(seasonId);
  await _resetDbSingletonForTests();
  const file = await backupFile();
  await LeagueStore.simulateNextDay(seasonId);
  localStorage.setItem("speed", "8");
  const now = await describeNow();
  await _resetDbSingletonForTests();
  const expectUnchanged = async () => {
    expect(databaseName()).toBe("ballgame");
    expect(directory().previous).toEqual([]);
    expect(localStorage.getItem("speed")).toBe("8");
    expectSameSeason(await describeNow(), now);
  };
  return { file, expectUnchanged };
}

it("changes nothing for a file that is damaged or from a newer version", async () => {
  const { file, expectUnchanged } = await playOnAfterBackup();
  const damaged = new Uint8Array(file);
  damaged[damaged.length >> 1] ^= 1;
  await expect(reviewFile(buffer(damaged))).rejects.toThrow(/damaged/);
  await expect(reviewFile(buffer(file.slice(0, file.length - 40)))).rejects.toThrow(
    /damaged|incomplete/,
  );

  const { data } = await decodeFile(buffer(file), stamp);
  const newer = data as { tables: { seasonGames: { version: number } } };
  newer.tables.seasonGames.version++;
  await expect(reviewFile(buffer(await encodeFile({ ...stamp, data: newer })))).rejects.toThrow(
    /newer version of Legends/,
  );
  await expectUnchanged();
}, 60_000);

it.each(["while the records are written", "while the settings change"])(
  "keeps what was there when a restore stops %s",
  async (when) => {
    const { file, expectUnchanged } = await playOnAfterBackup();
    const copy = await reviewFile(buffer(file));
    if (when.includes("records")) {
      // The device is full after a few tables. IndexedDB is the last to know.
      const add = IDBObjectStore.prototype.put;
      let writes = 0;
      vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(function (
        this: IDBObjectStore,
        ...args
      ) {
        if (++writes > 40) throw new DOMException("full", "QuotaExceededError");
        return add.apply(this, args);
      });
    } else {
      // The settings have changed, and only the note of which database is in use is missing.
      const real = localStorage;
      const full = (value: string) => value.includes("ballgameimport");
      vi.stubGlobal("localStorage", {
        get length() {
          return real.length;
        },
        key: (n: number) => real.key(n),
        getItem: (key: string) => real.getItem(key),
        removeItem: (key: string) => real.removeItem(key),
        setItem: (key: string, value: string) => {
          if (full(value)) throw new DOMException("full", "QuotaExceededError");
          real.setItem(key, value);
        },
      });
    }
    await expect(restore(copy)).rejects.toThrow(/full|save every record/i);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await expectUnchanged();
    // The half copy is gone, but for RxDB's own note of it.
    const left = (await indexedDB.databases()).map(({ name }) => name!);
    const tables = left.filter((name) => /import(?!.*_rxdb_internal$)/.test(name));
    if (when.includes("records")) expect(tables).toEqual([]);

    // And nothing is in the way of trying again.
    await _resetDbSingletonForTests();
    await restore(await reviewFile(buffer(file)));
    expect(databaseName()).not.toBe("ballgame");
    expect(directory().previous.map(({ name }) => name)).toEqual(["ballgame"]);
  },
  60_000,
);
