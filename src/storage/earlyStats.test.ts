/** Opens a database that was made with the layouts of March 17, 2026, in the real Dexie storage. */
import "fake-indexeddb/auto";

import { createRxDatabase, getAllCollectionDocuments, type RxJsonSchema } from "rxdb";
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import marchSchemas from "../test/safetyNet/databases/2026-03-17-schemas.json";
import { _resetDbSingletonForTests, getDb } from "./db";
import { convertEarlyStats } from "./earlyStats";
import * as raw from "./rawIndexedDb";

type Schema = RxJsonSchema<Record<string, unknown>>;

const at = "2026-03-18T00:00:00.000Z";
const inGame = {
  gameId: "g_1",
  teamId: "ct_1",
  opponentTeamId: "ct_2",
  nameAtGameTime: "Ann",
  createdAt: 5,
  schemaVersion: 1,
};
const counts = {
  ...{ outsPitched: 27, battersFaced: 30, pitchesThrown: 99, hitsAllowed: 3, walksAllowed: 0 },
  ...{ strikeoutsRecorded: 9, homersAllowed: 0, runsAllowed: 1, earnedRuns: 1 },
  ...{ saves: 0, holds: 0, blownSaves: 0 },
};
const batting = { atBats: 4, hits: 2 };

const makeMarchDatabase = async () => {
  const db = await createRxDatabase({
    name: "ballgame",
    storage: getRxStorageDexie(),
    multiInstance: false,
  });
  const { batterGameStats, pitcherGameStats, teams, completedGames } = await db.addCollections(
    Object.fromEntries(
      Object.entries(marchSchemas).map(([name, schema]) => [
        name,
        { schema: schema as unknown as Schema },
      ]),
    ),
  );
  await teams.insert({
    ...{ id: "ct_1", schemaVersion: 1, createdAt: at, updatedAt: at },
    ...{ name: "Gulls", nameLowercase: "gulls", metadata: {} },
  });
  await completedGames.insert({
    ...{ id: "g_1", playedAt: 5, seed: "s", rngState: null, innings: 9, schemaVersion: 1 },
    ...{ homeTeamId: "ct_1", awayTeamId: "ct_2", homeScore: 3, awayScore: 1 },
  });
  await batterGameStats.insert({
    ...{ ...inGame, id: "g_1:ct_1:p_1", playerKey: "p_1", playerId: "p_1" },
    ...{ role: "batter", batting },
  });
  await pitcherGameStats.insert({
    ...{ ...inGame, ...counts, id: "g_1:ct_1:p_2", pitcherKey: "p_2", pitcherId: "p_2" },
  });
  // One that was deleted must stay deleted.
  const removed = await batterGameStats.insert({
    ...{ ...inGame, id: "g_0:ct_1:p_1", playerKey: "p_1", playerId: "p_1" },
    ...{ role: "batter", batting },
  });
  await removed.remove();
  await db.close();
};

const expectEverything = async () => {
  const db = await getDb();
  expect((await db.teams.findOne("ct_1").exec())?.name).toBe("Gulls");
  expect(await db.completedGames.count().exec()).toBe(1);
  // By player, which needs an index that this database didn't have.
  expect(await db.batterGameStats.count().exec()).toBe(1);
  const [batter] = await db.batterGameStats
    .find({ selector: { playerId: "p_1" }, sort: [{ createdAt: "asc" }] })
    .exec();
  expect(batter.toJSON()).toEqual({
    ...{ ...inGame, id: "g_1:ct_1:p_1", playerId: "p_1", role: "batter" },
    batting: { ...batting, sacFlies: 0 },
  });
  const [pitcher] = await db.pitcherGameStats
    .find({ selector: { playerId: "p_2" }, sort: [{ createdAt: "asc" }] })
    .exec();
  expect(pitcher.toJSON()).toEqual({
    ...{ ...inGame, ...counts, id: "g_1:ct_1:p_2", playerId: "p_2" },
  });
};

beforeEach(async () => {
  vi.restoreAllMocks();
  await makeMarchDatabase();
});
afterEach(async () => {
  await _resetDbSingletonForTests();
  await raw.deleteRawDatabases();
});

it("opens with everything in it, and again the next time", async () => {
  await expectEverything();
  await _resetDbSingletonForTests();
  await expectEverything();
  // New results go in as usual.
  const db = await getDb();
  const next = { ...inGame, id: "g_2:ct_1:p_1", gameId: "g_2", playerId: "p_1" };
  await db.batterGameStats.insert({ ...next, role: "batter", batting: batting as never });
  expect(await db.batterGameStats.count({ selector: { playerId: "p_1" } }).exec()).toBe(2);
});

it("starts over when it was cut short between the two", async () => {
  const { changeRawRecords } = raw;
  const change = vi.spyOn(raw, "changeRawRecords");
  change.mockImplementation(async (name, convert) => {
    if (name.endsWith("pitcherGameStats")) throw new Error("closed");
    await changeRawRecords(name, convert);
  });
  await expect(getDb()).rejects.toThrow("closed");
  change.mockRestore();
  await expectEverything();
});

it("changes no record when one can't be converted", async () => {
  const name = raw.getRawDatabaseName("batterGameStats", 0);
  const before = await raw.readRawBackup();
  await expect(raw.changeRawRecords(name, () => ({ no: "key" }))).rejects.toThrow();
  expect((await raw.readRawBackup()).databases).toEqual(before.databases);
});

it("leaves the old layout on record for an upgrade to a higher version", async () => {
  const forgotten = async (version: number) => {
    const db = await createRxDatabase({
      name: "ballgame",
      storage: getRxStorageDexie(),
      multiInstance: false,
    });
    await convertEarlyStats(db, { batterGameStats: version, pitcherGameStats: version });
    const names = (await getAllCollectionDocuments(db.internalStore)).map(({ data }) => data.name);
    await db.close();
    return !names.includes("batterGameStats") && !names.includes("pitcherGameStats");
  };
  expect(await forgotten(1)).toBe(false);
  expect(await forgotten(0)).toBe(true);
  await expectEverything();
});
