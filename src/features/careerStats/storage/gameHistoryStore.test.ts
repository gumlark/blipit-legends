import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { fnv1a } from "@storage/hash";
import { readStoredDocs } from "@storage/storedDocs";
import type { CompletedGameRecord, ExportedGameHistory } from "@storage/types";

import {
  ENGINE_HISTORY_VERSION,
  GAME_HISTORY_EXPORT_KEY,
  makeGameHistoryStore,
} from "./gameHistoryStore";

vi.mock(import("@storage/storedDocs"), () => ({ readStoredDocs: vi.fn() }));
vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));

type Commit = ReturnType<typeof makeGameHistoryStore>["commitCompletedGame"];
type BatterRow = Parameters<Commit>[2][number];
type PitcherRow = NonNullable<Parameters<Commit>[3]>[number];

/** A table with these ids in it already. */
const table = (...ids: string[]) => {
  const remove = vi.fn().mockResolvedValue([]);
  return {
    remove,
    insert: vi.fn().mockResolvedValue(undefined),
    bulkInsert: vi.fn(async (rows: { id: string }[]) => ({ success: rows })),
    find: vi.fn(() => ({ remove, exec: async () => [] })),
    findOne: vi.fn(() => ({ exec: async (): Promise<unknown> => null })),
    findByIds: vi.fn((wanted: string[]) => ({
      exec: async () => new Map(wanted.filter((id) => ids.includes(id)).map((id) => [id, {}])),
    })),
  };
};

let db: Record<"completedGames" | "batterGameStats" | "pitcherGameStats", ReturnType<typeof table>>;
const store = makeGameHistoryStore(async () => db as unknown as BallgameDb);

const result: Omit<CompletedGameRecord, "id" | "schemaVersion"> = {
  playedAt: 1,
  seed: "abc",
  rngState: 42,
  homeTeamId: "ct_owls",
  awayTeamId: "ct_suns",
  homeScore: 5,
  awayScore: 3,
  innings: 9,
};
const batter = (playerId: string) => ({ teamId: "ct_owls", playerId }) as BatterRow;
const pitcher = (playerId: string) => ({ teamId: "ct_suns", playerId }) as PitcherRow;
const written = ({ bulkInsert }: ReturnType<typeof table>) =>
  bulkInsert.mock.calls.flatMap(([rows]) => rows.map(({ id }) => id));
/** What is counted as game "g" already. */
const counted = (...games: Partial<CompletedGameRecord>[]) => {
  for (const changes of games)
    vi.mocked(readStoredDocs).mockResolvedValueOnce([
      { ...result, id: "g", schemaVersion: 1, ...changes },
    ]);
};

beforeEach(() => {
  vi.mocked(readStoredDocs).mockReset().mockResolvedValue([]);
  db = { completedGames: table(), batterGameStats: table(), pitcherGameStats: table() };
});

describe("counting a finished game", () => {
  it("stores the game and a row for each player, all in the same version", async () => {
    const game = { ...result, schemaVersion: ENGINE_HISTORY_VERSION };
    await store.commitCompletedGame("g", game, [batter("bat")], [pitcher("ace")]);
    expect(db.completedGames.insert).toHaveBeenCalledExactlyOnceWith({ ...game, id: "g" });
    expect(db.batterGameStats.bulkInsert).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: "g:ct_owls:bat", schemaVersion: ENGINE_HISTORY_VERSION }),
    ]);
    expect(db.pitcherGameStats.bulkInsert).toHaveBeenCalledExactlyOnceWith([
      expect.objectContaining({ id: "g:ct_suns:ace", schemaVersion: ENGINE_HISTORY_VERSION }),
    ]);
  });

  it("adds only the rows that are missing after it was cut short", async () => {
    counted({});
    db.batterGameStats = table("g:ct_owls:bat");
    db.pitcherGameStats = table("g:ct_suns:ace");
    const batters = [batter("bat"), batter("sub")];
    await store.commitCompletedGame("g", result, batters, [pitcher("ace")]);
    expect(db.completedGames.insert).not.toHaveBeenCalled();
    expect(written(db.batterGameStats)).toEqual(["g:ct_owls:sub"]);
    expect(written(db.pitcherGameStats)).toEqual([]);
  });

  it.each([
    ["another score", { homeScore: 6 }],
    ["another save", { committedBySaveId: "other" }],
    ["the earlier version", { schemaVersion: 1 }],
  ])("adds nothing to one that was counted with %s", async (_, changes) => {
    counted({ schemaVersion: ENGINE_HISTORY_VERSION, ...changes });
    const game = { ...result, schemaVersion: ENGINE_HISTORY_VERSION, committedBySaveId: "mine" };
    await store.commitCompletedGame("g", game, [batter("bat")]);
    expect(db.completedGames.insert).not.toHaveBeenCalled();
    expect(db.batterGameStats.bulkInsert).not.toHaveBeenCalled();
  });

  it("goes on when another tab stored the same game a moment before", async () => {
    db.completedGames.insert.mockRejectedValue({ code: "CONFLICT" });
    await store.commitCompletedGame("g", result, [batter("bat")]);
    expect(written(db.batterGameStats)).toEqual(["g:ct_owls:bat"]);
  });

  it("stores no rows for a game that couldn't be stored", async () => {
    db.completedGames.insert.mockRejectedValue(new Error("disk full"));
    await expect(store.commitCompletedGame("g", result, [batter("bat")])).rejects.toThrow("full");
    expect(db.batterGameStats.bulkInsert).not.toHaveBeenCalled();
  });
});

describe("replacing an earlier run of a game", () => {
  it.each([
    ["removes it with its rows when it ended differently", 6, 1],
    ["keeps it when it is the same run", 5, 0],
  ])("%s", async (_, homeScore, times) => {
    const exec = async () => ({ ...result, schemaVersion: 1, homeScore });
    db.completedGames.findOne.mockReturnValue({ exec });
    await store.replaceCompletedGame("g", result, [batter("bat")]);
    for (const { remove } of Object.values(db)) expect(remove).toHaveBeenCalledTimes(times);
    expect(written(db.batterGameStats)).toEqual(["g:ct_owls:bat"]);
  });
});

describe("a file with game history", () => {
  const file = (changes: Partial<ExportedGameHistory> = {}): string => {
    const games: CompletedGameRecord[] = ["old", "new"].map((id) => ({
      ...result,
      id,
      schemaVersion: 1,
    }));
    const payload = { games, playerGameStats: [], pitcherGameStats: [], requiredTeamIds: [] };
    const sig = fnv1a(GAME_HISTORY_EXPORT_KEY + JSON.stringify(payload));
    const bundle = { type: "gameHistory", formatVersion: 1, exportedAt: "", payload, sig };
    return JSON.stringify({ ...bundle, ...changes });
  };
  const teams = new Set(["ct_owls", "ct_suns"]);

  it("adds the games that aren't there yet, and says how many", async () => {
    db.completedGames = table("old");
    const counts = await store.importGameHistory(file(), teams);
    expect(counts).toMatchObject({ gamesCreated: 1, gamesSkipped: 1 });
    expect(written(db.completedGames)).toEqual(["new"]);
  });

  it.each([
    ["isn't one", "{", /Invalid JSON/],
    ["is of another kind", file({ type: "teams" as never }), /Unexpected bundle type/],
    ["is newer", file({ formatVersion: 9 as never }), /Unsupported/],
    ["was changed", file({ sig: "0" }), /signature is invalid/],
  ])("is refused when it %s", async (_, json, reason) => {
    await expect(store.importGameHistory(json, teams)).rejects.toThrow(reason);
    expect(db.completedGames.bulkInsert).not.toHaveBeenCalled();
  });

  it("is refused while a team of its games is missing", async () => {
    const some = new Set(["ct_owls"]);
    await expect(store.importGameHistory(file(), some)).rejects.toThrow(
      "Missing team IDs: ct_suns",
    );
  });
});
