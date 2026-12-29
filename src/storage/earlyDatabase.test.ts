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
import { convertEarlyRecords, EARLY_VERSIONS } from "./earlyDatabase";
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
    for (const doc of await collection.find().exec())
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

it("still tells today's layouts from the early ones", () => {
  // When this fails, compare the stored layout itself in earlyCollections as well.
  for (const [name, { schema }] of Object.entries(COLLECTION_CONFIGS))
    if (name in EARLY_VERSIONS) expect(schema.version, name).toBeLessThan(EARLY_VERSIONS[name]);
});

it("gives players made in the editor an id that lasts, everywhere", () => {
  const converted = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { id: "ct_1:ep_177_1", playerId: "ep_177_1", teamId: "ct_1", section: "lineup", role: "" },
    ],
    saves: [{ id: "s", state: { order: ["ep_177_1"], stats: { ep_177_1: 3 }, note: "step_1_2" } }],
    playerGameStats: [
      ...[{ id: "1", gameId: "g", teamId: "custom:ct_1", playerKey: "ep_177_1", batting: {} }],
    ],
  });
  expect(converted.players[0].id).toBe("p_177_1");
  expect(converted.saves[0].state).toEqual({
    ...{ order: ["p_177_1"], stats: { p_177_1: 3 }, note: "step_1_2" },
  });
  expect(converted.batterGameStats[0].playerId).toBe("p_177_1");
});

it("fills in what the early app let a player do without", () => {
  const player = { teamId: "ct_1", section: "lineup", role: "two-way" };
  const { players } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { ...player, id: "a", batting: { contact: 60, power: 40, speed: 30 } },
      { ...player, id: "b", section: "pitchers", position: "P", pitchingRole: "SP" },
    ],
  });
  expect(players).toMatchObject([
    {
      ...{ role: "batter", position: "DH", handedness: "R" },
      batting: { contact: 60, power: 40, speed: 30, stamina: 50 },
    },
    {
      ...{ role: "pitcher", position: "SP", handedness: "R" },
      pitching: { velocity: 50, control: 50, movement: 50, stamina: 60 },
    },
  ]);
  const { players: some } = convertEarlyRecords({
    players: [
      { ...player, id: "c", section: "pitchers", pitching: { velocity: 100, control: 60 } },
    ],
  });
  expect(some[0].pitching).toMatchObject({ velocity: 100, control: 60, movement: 0 });
});

it("keeps early teams and players apart from those a newer app has made since", () => {
  const line = { gameId: "g", batting: {} };
  const early = {
    customTeams: [team("ct_1", { name: "Hawks" }), team("ct_2")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1", role: "batter" },
      { id: "ct_2:p2", playerId: "p2", teamId: "ct_2", role: "batter" },
      { id: "ct_2:p3", playerId: "p3", teamId: "ct_2", role: "batter" },
    ],
    playerGameStats: [
      { ...line, id: "1", teamId: "custom:ct_1", playerKey: "ct_1:p1", playerId: "p1" },
    ],
    saves: [
      { id: "s", homeTeamId: "custom:ct_1", awayTeamId: "custom:ct_2", up: ["p1", "p2", "p3"] },
    ],
  };
  const newer: Parameters<typeof convertEarlyRecords>[1] = {
    teams: [{ id: "ct_1", name: "HAWKS", createdAt: "later", updatedAt: "b" }],
    players: new Map([
      ["p1", "ct_1"],
      ["p2", "ct_9"],
    ]),
  };
  const first = convertEarlyRecords(early, newer);
  expect(first.teams.map(({ id, name }) => [id, name])).toEqual([
    ["ct_1_early", "Hawks (before March 17)"],
    ["ct_2", "ct_2"],
  ]);
  expect(first.players.map(({ id, teamId }) => [id, teamId])).toEqual([
    ["ct_1_early:p1", "ct_1_early"],
    ["ct_2:p2", "ct_2"],
    ["p3", "ct_2"],
  ]);
  expect(first.batterGameStats).toMatchObject([
    { teamId: "ct_1_early", playerId: "ct_1_early:p1" },
  ]);
  expect(first.saves).toEqual([
    {
      ...{ id: "s", homeTeamId: "ct_1_early", awayTeamId: "ct_2" },
      up: ["ct_1_early:p1", "ct_2:p2", "p3"],
    },
  ]);

  // Cut short after adding all of it, it makes the same records again.
  const again = convertEarlyRecords(early, {
    teams: [...newer.teams, ...(first.teams as unknown as typeof newer.teams)],
    players: new Map([
      ...newer.players,
      ...first.players.map(({ id, teamId }) => [id, teamId as string] as const),
    ]),
  });
  expect(again).toEqual(first);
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

it("doesn't give a newer team the games of an early one that was deleted", () => {
  const { batterGameStats, completedGames } = convertEarlyRecords(
    {
      games: [{ id: "g", homeTeamId: "custom:ct_1", awayTeamId: "custom:ct_12", inning: 1 }],
      playerGameStats: [
        { id: "1", gameId: "g", teamId: "custom:ct_1", playerKey: "pl_a", batting: {} },
      ],
    },
    {
      teams: [{ id: "ct_1", name: "Hawks", createdAt: "later", updatedAt: "later" }],
      players: new Map(),
    },
  );
  expect(completedGames).toEqual([
    { id: "g", homeTeamId: "ct_1_early", awayTeamId: "ct_12", inning: 1 },
  ]);
  expect(batterGameStats[0].teamId).toBe("ct_1_early");
});

it("takes a player's line that is there twice once", () => {
  const line = { gameId: "g", teamId: "custom:ct_1", batting: {} };
  const { batterGameStats } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [{ id: "ct_1:p1", playerId: "p1", teamId: "ct_1", globalPlayerId: "pl_a" }],
    playerGameStats: [
      { ...line, id: "1", playerKey: "pl_a", playerId: "p1", nth: 1 },
      { ...line, id: "2", playerKey: "custom:ct_1:p1", playerId: "p1", nth: 2 },
    ],
  });
  expect(batterGameStats).toMatchObject([{ playerId: "p1", nth: 1 }]);
});

it("gives two players of one id different ones, whatever their records are called", () => {
  const { players } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1" },
      { id: "p1", playerId: "p1", teamId: null },
    ],
  });
  expect(players.map(({ id }) => id)).toEqual(["p1", "p1_2"]);
});

const team = (id: string, more = {}) => ({ id, name: id, createdAt: "a", updatedAt: "b", ...more });

it("keeps apart players of two teams with the same id, and follows a traded one", () => {
  const line = { gameId: "g", batting: {} };
  const { players, batterGameStats } = convertEarlyRecords({
    customTeams: [team("ct_1"), team("ct_2")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1", globalPlayerId: "pl_a", role: "batter" },
      { id: "ct_2:p1", playerId: "p1", teamId: "ct_2", globalPlayerId: "pl_b", role: "two-way" },
      { id: "ct_2:p9", playerId: "p9", teamId: null, globalPlayerId: "pl_c", role: "batter" },
    ],
    playerGameStats: [
      { ...line, id: "1", teamId: "custom:ct_1", playerKey: "pl_a", playerId: "p1" },
      { ...line, id: "2", teamId: "custom:ct_2", playerKey: "pl_b", playerId: "p1" },
      { ...line, id: "3", teamId: "custom:ct_1", playerKey: "pl_c", playerId: "p5" },
      { ...line, id: "4", teamId: "Yankees", playerKey: "Yankees:b1", playerId: "b1" },
    ],
  });
  expect(players.map(({ id, teamId, role }) => [id, teamId, role])).toEqual([
    ["p1", "ct_1", "batter"],
    ["ct_2:p1", "ct_2", "batter"],
    ["p9", "team_free_agents", "batter"],
  ]);
  expect(batterGameStats.map(({ playerId }) => playerId)).toEqual([
    "p1",
    "ct_2:p1",
    "p9",
    "Yankees:b1",
  ]);
});

it("takes players from inside a team that was never opened", () => {
  const roster = {
    lineup: [{ id: "p1", name: "Ann", role: "batter", sig: "x" }],
    bench: [],
    pitchers: [{ id: "p2", name: "Bo", role: "pitcher" }],
  };
  const { teams, players } = convertEarlyRecords({ customTeams: [team("ct_1", { roster })] });
  expect(teams[0]).not.toHaveProperty("roster");
  expect(players).toMatchObject([
    { id: "p1", teamId: "ct_1", section: "lineup", orderIndex: 0, name: "Ann", createdAt: "a" },
    { id: "p2", teamId: "ct_1", section: "pitchers", orderIndex: 0, name: "Bo" },
  ]);
  expect(players[0]).not.toHaveProperty("sig");
});
