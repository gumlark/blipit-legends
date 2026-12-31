import "fake-indexeddb/auto";

import { encodeBackup } from "@gumlark/blipit-core/progress";
import { Dexie } from "dexie";
import { afterEach, beforeEach, expect, it } from "vitest";

import { _resetDbSingletonForTests, COLLECTION_CONFIGS, getDb } from "@storage/db";

import { isInUse, restore, review } from "./portable";

/** jsdom has no locks. The browser tests cover a second tab that holds this one. */
Object.defineProperty(navigator, "locks", {
  configurable: true,
  value: {
    request: async (_: string, ...rest: unknown[]) =>
      (rest.at(-1) as (lock: object) => unknown)({}),
  },
});

const clear = async () => {
  await _resetDbSingletonForTests();
  for (const { name } of await indexedDB.databases()) await Dexie.delete(name!);
  localStorage.clear();
  sessionStorage.clear();
};
beforeEach(clear);
afterEach(clear);

const empty = () => ({
  prefs: { local: {}, tab: {} },
  tables: Object.fromEntries(
    Object.entries(COLLECTION_CONFIGS).map(([key, { schema }]) => [
      key,
      { version: schema.version, records: [] as object[] },
    ]),
  ),
});

it("still knows its copy after a save from before the engine has moved", async () => {
  const data = empty();
  data.tables.saves.records = [
    {
      id: "save_old",
      name: "Old game",
      seed: "1",
      homeTeamId: "a",
      awayTeamId: "b",
      createdAt: 1,
      updatedAt: 1,
      progressIdx: -1,
      setup: {},
      schemaVersion: 1,
    },
  ];
  const copy = await review(await encodeBackup("legends", data));
  await restore(copy);
  expect(await isInUse(copy)).toBe(true);

  // As resuming it does: the game is stored for the engine and the old save is gone.
  await _resetDbSingletonForTests();
  const db = await getDb();
  await db.engineGames.insert({
    id: "game_1",
    seasonGameId: "",
    status: "live",
    updated: 2,
    format: 1,
    body: { app: { carriedFrom: "save_old" } } as never,
  });
  await (await db.saves.findOne("save_old").exec())!.remove();
  await _resetDbSingletonForTests();
  expect(await isInUse(copy)).toBe(true);
  await expect(restore(copy)).rejects.toThrow("already in use");
});

it("still knows its copy after a finished game has dropped its plays", async () => {
  const data = empty();
  data.tables.engineGames.records = [
    { id: "game_1", seasonGameId: "", status: "live", updated: 1, format: 1, body: {} },
  ];
  data.tables.engineEvents.records = [
    { id: "game_1-1-0", gameId: "game_1", inning: 1, batting: 0, events: [] },
  ];
  const copy = await review(await encodeBackup("legends", data));
  await restore(copy);

  await _resetDbSingletonForTests();
  const db = await getDb();
  await (await db.engineEvents.findOne("game_1-1-0").exec())!.remove();
  await _resetDbSingletonForTests();
  expect(await isInUse(copy)).toBe(true);
});
