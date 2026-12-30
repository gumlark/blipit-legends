import "fake-indexeddb/auto";

import { beforeEach, expect, it } from "vitest";

import { addRawRecords, deleteRawDatabase, getRawDatabaseName } from "@storage/rawIndexedDb";

import { hasPlayed } from "./hasPlayed";

const add = (collection: string, version: number, rows: object[]) =>
  addRawRecords(getRawDatabaseName(collection, version), ["docs"], { docs: rows });
const names = async () => (await indexedDB.databases()).map(({ name }) => name!);

beforeEach(async () => {
  for (const name of await names()) await deleteRawDatabase(name);
});

it("finds nothing in a new browser, and leaves nothing behind", async () => {
  expect(await hasPlayed()).toBe(false);
  expect(await names()).toEqual([]);
});

it("doesn't count teams or erased games", async () => {
  await add("teams", 6, [{ id: "t", _deleted: "0" }]);
  await add("saves", 0, [{ id: "erased", _deleted: "1" }]);
  expect(await hasPlayed()).toBe(false);
});

it.each(["seasons", "saves", "engineGames"])("finds %s of any version", async (collection) => {
  await add(collection, 0, [{ id: "a", _deleted: "0" }]);
  expect(await hasPlayed()).toBe(true);
});
