import type { SeasonGameRecord, SeasonRecord } from "@feat/league/storage/types";
import type { RxCollection } from "rxdb";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";

import {
  assertSeasonUpToDate,
  isSeasonActive,
  readStored,
  withSeasonLock,
  withSeasonLockIfFree,
} from "./seasonLock";

// RxDB only turns the question into its own form here.
vi.mock(import("rxdb"), () => ({
  normalizeMangoQuery: vi.fn((_schema, query) => query as never),
  prepareQuery: vi.fn((_schema, query) => ({ query }) as never),
}));

/** A table that has `stored` on the disk, while this tab still knows it as `known`. */
const table = <T extends { id: string }>(stored: T[], known: T[] = stored) => {
  const query = vi.fn().mockResolvedValue({ documents: stored });
  return {
    schema: { jsonSchema: {} },
    storageInstance: { query },
    findByIds: () => ({ exec: async () => new Map(known.map((row) => [row.id, row])) }),
    findOne: (id: string) => ({ exec: async () => known.find((row) => row.id === id) ?? null }),
  };
};

const later = () => {
  let finish = () => {};
  const done = new Promise<void>((resolve) => (finish = resolve));
  return { done, finish };
};

describe("readStored", () => {
  it("asks the disk for what matches, and never for what was deleted", async () => {
    const games = table([{ id: "g1" }]);
    const found = await readStored(games as unknown as RxCollection, { seasonId: "s1" });
    expect(found).toEqual([{ id: "g1" }]);
    const [{ query }] = games.storageInstance.query.mock.calls[0];
    expect(query.selector).toEqual({ seasonId: "s1", _deleted: false });
  });
});

describe("the season's lock", () => {
  // Without the Web Locks API, turns within the tab are what is left.
  beforeEach(() => vi.stubGlobal("navigator", {}));

  it("runs one task after the other, also after one that failed", async () => {
    const order: string[] = [];
    const first = later();
    const running = withSeasonLock(async () => {
      await first.done;
      order.push("first");
      throw new Error("no");
    });
    const second = withSeasonLock(async () => order.push("second"));
    first.finish();
    await expect(running).rejects.toThrow("no");
    await second;
    expect(order).toEqual(["first", "second"]);
  });

  it("skips a task that can wait for another time while one is running", async () => {
    const first = later();
    const extra = vi.fn();
    const running = withSeasonLock(() => first.done);
    await withSeasonLockIfFree(extra);
    expect(extra).not.toHaveBeenCalled();
    first.finish();
    await running;
    await withSeasonLockIfFree(extra);
    expect(extra).toHaveBeenCalledOnce();
  });

  it("skips it as well when another tab has the lock", async () => {
    const request = vi.fn((_name: string, _options: object, run: (lock: null) => unknown) =>
      run(null),
    );
    vi.stubGlobal("navigator", { locks: { request } });
    const extra = vi.fn();
    await withSeasonLockIfFree(extra);
    expect(request).toHaveBeenCalledOnce();
    expect(extra).not.toHaveBeenCalled();
  });
});

describe("a season that another tab may have changed", () => {
  const season = (changes: Partial<SeasonRecord> = {}) =>
    ({ id: "s1", status: "active", currentGameDay: 3, ...changes }) as SeasonRecord;
  const game = (status: SeasonGameRecord["status"]) => ({ id: "g1", status }) as SeasonGameRecord;
  const dbOf = (
    seasons: ReturnType<typeof table<SeasonRecord>>,
    seasonGames = table([game("scheduled")]),
  ) => ({ seasons, seasonGames }) as unknown as BallgameDb;

  it.each([
    [true, [season()]],
    [false, [season({ status: "abandoned" })]],
    [false, []],
  ])("is active: %s", async (isActive, stored) => {
    expect(await isSeasonActive(dbOf(table(stored)), "s1")).toBe(isActive);
  });

  it("can go on when this tab knows all of it", async () => {
    // No team to manage is stored in two ways.
    const seasons = table([season({ userCustomTeamId: null })], [season()]);
    await expect(assertSeasonUpToDate(dbOf(seasons), "s1")).resolves.toBeUndefined();
  });

  it.each([
    ["has played on", { currentGameDay: 4 }],
    ["has ended it", { status: "complete" as const }],
    ["has picked a team to manage", { userCustomTeamId: "owls" }],
  ])("can't go on here once another tab %s", async (_, changes) => {
    const seasons = table([season(changes)], [season()]);
    await expect(assertSeasonUpToDate(dbOf(seasons), "s1")).rejects.toThrow("in another tab");
  });

  it("can't go on here once another tab has played a game of it", async () => {
    const games = table([game("completed")], [game("scheduled")]);
    const db = dbOf(table([season()]), games);
    await expect(assertSeasonUpToDate(db, "s1")).rejects.toThrow("in another tab");
  });
});
