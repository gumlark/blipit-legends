import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PROFILE_KEY } from "@storage/progressProfile";

import { noRoomFor } from "./room";
import { dropUnfinishedCopy, noteUnfinishedCopy } from "./unfinishedCopy";

const half = "ballgameimport" + "a".repeat(32);
const other = "ballgameimport" + "b".repeat(32);
const databasesOf = (name: string) => [`rxdb-dexie-${name}--0--saves`, `rxdb-dexie-${name}--1--x`];
const create = (name: string) =>
  new Promise<void>((resolve) => {
    const request = indexedDB.open(name, 1);
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
const names = async () => (await indexedDB.databases()).map(({ name }) => name!).sort();

beforeEach(async () => {
  localStorage.clear();
  for (const name of [half, other, "ballgame"].flatMap(databasesOf)) await create(name);
});
afterEach(async () => {
  localStorage.clear();
  for (const name of await names()) indexedDB.deleteDatabase(name);
});

describe("what is left of a copy that was cut off", () => {
  it("goes, and nothing else does", async () => {
    noteUnfinishedCopy(half);
    await dropUnfinishedCopy();
    expect(await names()).toEqual([other, "ballgame"].flatMap(databasesOf).sort());
    // Once is enough.
    await create(databasesOf(half)[0]);
    await dropUnfinishedCopy();
    expect(await names()).toContain(databasesOf(half)[0]);
  });

  it("stays when it came into use after all, or was used before", async () => {
    const before = await names();
    for (const [active, previous] of [
      [half, "ballgame"],
      [other, half],
    ]) {
      const prefs = { local: {}, tab: {} };
      localStorage.setItem(
        PROFILE_KEY,
        JSON.stringify({ active: { name: active }, previous: [{ name: previous, prefs }] }),
      );
      noteUnfinishedCopy(half);
      await dropUnfinishedCopy();
      expect(await names()).toEqual(before);
    }
  });

  it("is never the first game, nor anything unknown", async () => {
    const before = await names();
    // The list of games is lost, and with it which of these is the player's.
    for (const name of [null, "ballgame", "something-else"]) {
      if (name) noteUnfinishedCopy(name);
      await dropUnfinishedCopy();
      expect(await names()).toEqual(before);
    }
  });
});

describe("room for a second copy", () => {
  const MB = 1024 * 1024;
  const withStorage = (estimate?: () => Promise<StorageEstimate>) =>
    vi.stubGlobal("navigator", { storage: estimate && { estimate } });
  afterEach(() => vi.unstubAllGlobals());

  it("says how much is missing", async () => {
    withStorage(async () => ({ quota: 100 * MB, usage: 95 * MB }));
    expect(await noRoomFor(2 * MB)).toBeNull();
    expect(await noRoomFor(10 * MB)).toMatch(/Free about 15 MB .* Nothing has changed/);
  });

  it("lets a copy try when the browser doesn't tell", async () => {
    withStorage();
    expect(await noRoomFor(10 * MB)).toBeNull();
    withStorage(async () => ({}));
    expect(await noRoomFor(10 * MB)).toBeNull();
    withStorage(() => Promise.reject(new Error("no")));
    expect(await noRoomFor(10 * MB)).toBeNull();
  });
});
