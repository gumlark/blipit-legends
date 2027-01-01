/**
 * Opens a database that the app of March 17, 2026 (c1376be0) made in Chrome: its two demo teams and
 * two imported ones, two finished games and one left in the 9th inning.
 */
import "fake-indexeddb/auto";

import { GameHistoryStore } from "@feat/careerStats/storage/gameHistoryStore";
import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { createAjv } from "rxdb/plugins/validate-ajv";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { _resetDbSingletonForTests, COLLECTION_CONFIGS, getDb } from "./db";
import recording from "./earlyDatabase.recorded.json";
import * as raw from "./rawIndexedDb";

type Row = Record<string, unknown> & { id: string };

const docsOf = (collection: string) =>
  recording.databases
    .find(({ name }) => name.endsWith(`--${collection}`))!
    .stores.find(({ name }) => name === "docs")!.rows as unknown as Row[];

const restore = () =>
  Promise.all(
    recording.databases.map(
      ({ name, version, stores }) =>
        new Promise<void>((resolve, reject) => {
          const opening = indexedDB.open(name, version);
          opening.onupgradeneeded = () => {
            for (const { name: storeName, keyPath, autoIncrement, indexes, rows } of stores) {
              const store = opening.result.createObjectStore(storeName, { keyPath, autoIncrement });
              for (const index of indexes) store.createIndex(index.name, index.keyPath, index);
            }
          };
          opening.onsuccess = () => {
            const database = opening.result;
            const tx = database.transaction([...database.objectStoreNames], "readwrite");
            for (const { name: storeName, rows } of stores)
              for (const row of rows) tx.objectStore(storeName).put(row);
            tx.oncomplete = () => {
              database.close();
              resolve();
            };
            tx.onerror = () => reject(tx.error);
          };
          opening.onerror = () => reject(opening.error);
        }),
    ),
  );

const counts = async () => {
  const db = await getDb();
  return Object.fromEntries(
    await Promise.all(
      Object.entries(db.collections).map(async ([name, collection]) => [
        name,
        await collection.count().exec(),
      ]),
    ),
  );
};
const EVERYTHING = {
  ...{ teams: 4, players: 54, saves: 3, events: 847 },
  ...{ completedGames: 2, batterGameStats: 41, pitcherGameStats: 8, seasons: 0, engineGames: 0 },
};

beforeEach(async () => {
  vi.restoreAllMocks();
  await restore();
});
afterEach(async () => {
  await _resetDbSingletonForTests();
  await raw.deleteRawDatabases();
});

it("opens with everything in it, and again the next time", async () => {
  expect(await counts()).toMatchObject(EVERYTHING);

  const teams = await CustomTeamStore.listCustomTeams();
  expect(teams.map(({ city, name }) => [city, name].filter(Boolean).join(" ")).sort()).toEqual([
    "Lakewood Legends",
    "Locals",
    "Riverside Rockets",
    "Visitors",
  ]);
  const legends = teams.find(({ id }) => id === "ct_demo_lak")!;
  const { lineup, bench, pitchers } = legends.roster;
  expect([lineup.length, bench!.length, pitchers.length]).toEqual([9, 4, 4]);
  expect(lineup[0]).toMatchObject({
    ...{ id: "p_7CMr25E5U3cd", name: "Trevor Walsh", position: "C", handedness: "R" },
    batting: { contact: 58, power: 52, speed: 40 },
  });

  // Everybody's career leads to a player on a team.
  const db = await getDb();
  const lines = [
    ...(await db.batterGameStats.find().exec()),
    ...(await db.pitcherGameStats.find().exec()),
  ];
  const players = new Map((await db.players.find().exec()).map((one) => [one.id, one]));
  for (const line of lines) {
    expect(players.get(line.playerId)?.teamId).toBe(line.teamId);
    expect(players.get(line.playerId)?.name).toBe(line.nameAtGameTime);
  }
  expect(await GameHistoryStore.getTeamCareerSummary("ct_demo_riv")).toMatchObject({
    gamesPlayed: 2,
  });
  const saves = await SaveStore.listSaves();
  expect(saves).toHaveLength(3);
  expect(JSON.stringify(saves)).not.toContain("custom:");

  await _resetDbSingletonForTests();
  expect(await counts()).toMatchObject(EVERYTHING);
});

it("fits today's layout", async () => {
  const db = await getDb();
  const ajv = createAjv({ strict: false });
  for (const [name, collection] of Object.entries(db.collections)) {
    const { schema } = COLLECTION_CONFIGS[name as keyof typeof COLLECTION_CONFIGS];
    const valid = ajv.compile({ ...schema, additionalProperties: false });
    // By id, since the stand-in for IndexedDB takes seconds to walk through every event.
    const stored = await raw.readRawRecords(raw.getRawDatabaseName(name, schema.version), "docs");
    const docs = await collection.findByIds((stored as Row[]).map(({ id }) => id)).exec();
    expect(docs.size, name).toBe(await collection.count().exec());
    for (const doc of docs.values())
      expect(valid(doc.toJSON()), `${name} ${ajv.errorsText(valid.errors)}`).toBe(true);
  }
});

it("keeps the originals, unchanged", async () => {
  await getDb();
  const kept = (await raw.readRawBackup()).databases["rxdb-dexie-ballgame--0--before-march-17"];
  for (const [name, rows] of Object.entries(kept)) expect(rows, name).toEqual(docsOf(name));
  expect(Object.keys(kept)).toHaveLength(6);
});

it("doesn't bring back what was deleted later", async () => {
  await CustomTeamStore.deleteCustomTeam("ct_fixture_away_00");
  await _resetDbSingletonForTests();
  expect(await counts()).toMatchObject({ teams: 3 });
});

it.each([
  ["copying the originals", "addRawRecords", 0],
  ["clearing them", "clearRawDatabaseIfUnchanged", 0],
  ["clearing them, partway", "clearRawDatabaseIfUnchanged", 2],
  ["adding them", "readRawRecords", 9],
] as const)("starts over when it was cut short while %s", async (_when, step, after) => {
  const real = raw[step] as (...args: unknown[]) => Promise<unknown>;
  const spy = vi.spyOn(raw, step) as unknown as { mockImplementation: (f: unknown) => void };
  let calls = 0;
  spy.mockImplementation(async (...args: unknown[]) => {
    if (calls++ === after) throw new Error("closed");
    return real(...args);
  });
  await expect(getDb()).rejects.toThrow("closed");
  vi.restoreAllMocks();
  await _resetDbSingletonForTests();
  expect(await counts()).toMatchObject(EVERYTHING);
});

it("also takes what a tab with the early app writes while the originals are copied", async () => {
  const real = raw.addRawRecords;
  let calls = 0;
  vi.spyOn(raw, "addRawRecords").mockImplementation(async (...args) => {
    await real(...args);
    if (calls++ === 0)
      await raw.changeRawRecords("rxdb-dexie-ballgame--4--customTeams", (row) =>
        row.id === "ct_demo_lak" ? { ...row, name: "Renamed" } : row,
      );
  });
  const db = await getDb();
  expect(calls).toBe(2);
  expect((await db.teams.findOne("ct_demo_lak").exec())!.name).toBe("Renamed");
  const kept = (await raw.readRawBackup()).databases["rxdb-dexie-ballgame--0--before-march-17"];
  expect(kept.customTeams).toContainEqual(expect.objectContaining({ name: "Renamed" }));
});

it("lets a team be saved again, with the same players", async () => {
  for (const { id, roster } of await CustomTeamStore.listCustomTeams()) {
    await CustomTeamStore.updateCustomTeam(id, { roster });
    const again = (await CustomTeamStore.getCustomTeam(id))!;
    expect(again.roster.lineup.map((one) => one.id)).toEqual(roster.lineup.map((one) => one.id));
  }
});

it("lists the originals in a browser that can't list its databases", async () => {
  await getDb();
  const all = await raw.listRawDatabases();
  expect(all).toContain("rxdb-dexie-ballgame--0--before-march-17");
  vi.stubGlobal("indexedDB", { open: indexedDB.open.bind(indexedDB) });
  try {
    expect(await raw.listRawDatabases()).toContain("rxdb-dexie-ballgame--0--before-march-17");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("opens beside what a newer app has made since, with everything of both", async () => {
  await getDb();
  await _resetDbSingletonForTests();
  // The same ids, as the demo teams have, but teams of their own.
  const { version } = COLLECTION_CONFIGS.teams.schema;
  await raw.changeRawRecords(raw.getRawDatabaseName("teams", version), (row) => ({
    ...row,
    createdAt: "2026-06-01T00:00:00.000Z",
  }));
  await restore();
  expect(await counts()).toMatchObject({
    ...{ teams: 8, players: 108, saves: 3, completedGames: 2 },
    ...{ batterGameStats: 82, pitcherGameStats: 16 },
  });
  const db = await getDb();
  const players = new Map((await db.players.find().exec()).map((one) => [one.id, one]));
  for (const line of await db.batterGameStats.find().exec())
    expect(players.get(line.playerId)?.teamId).toBe(line.teamId);
  const names = (await CustomTeamStore.listCustomTeams()).map(({ name }) => name);
  expect(new Set(names).size).toBe(8);
});
