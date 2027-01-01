import "fake-indexeddb/auto";

import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { PlayerRecord, TeamPlayer, TeamRoster } from "@storage/types";
import { makePlayer } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";

import {
  fetchTeamPlayers,
  removeTeamPlayerRecords,
  writePlayerRecords,
} from "./customTeamPlayerDocs";
import { makeCustomTeamStore } from "./customTeamStore";

const makeRoster = (overrides: Partial<TeamRoster> = {}): TeamRoster => ({
  schemaVersion: 1,
  lineup: [],
  bench: [],
  pitchers: [],
  ...overrides,
});

let db: BallgameDb;
let store: ReturnType<typeof makeCustomTeamStore>;

beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());
  store = makeCustomTeamStore(() => Promise.resolve(db));
});

afterEach(async () => {
  await db.close();
});

describe("fetchTeamPlayers", () => {
  it("returns empty array when no players exist for team", async () => {
    const players = await fetchTeamPlayers(db, "nonexistent-team");
    expect(players).toEqual([]);
  });

  it("returns player records for a team", async () => {
    const teamId = await store.createCustomTeam({
      name: "Fetch Test Team",
      roster: {
        lineup: [makePlayer({ name: "Alice" })],
        bench: [makePlayer({ name: "Bob" })],
        pitchers: [],
      },
    });
    const players = await fetchTeamPlayers(db, teamId);
    expect(players.length).toBe(2);
    const names = players.map((p) => p.name);
    expect(names).toContain("Alice");
    expect(names).toContain("Bob");
  });
});

describe("a team's roster, put together from its stored players", () => {
  it("has everyone in their place and order, without the fields of the storage", async () => {
    const roster = {
      lineup: ["L0", "L1", "L2"].map((name) => makePlayer({ name })),
      bench: ["B0", "B1"].map((name) => makePlayer({ name })),
      pitchers: [makePlayer({ name: "P0", role: "pitcher" })],
    };
    const team = await store.getCustomTeam(
      await store.createCustomTeam({ name: "Order Team", roster }),
    );
    const { lineup, bench = [], pitchers } = team!.roster;
    const names = [lineup, bench, pitchers].map((players) => players.map(({ name }) => name));
    expect(names).toEqual([["L0", "L1", "L2"], ["B0", "B1"], ["P0"]]);
    for (const field of ["teamId", "section", "orderIndex", "schemaVersion"])
      expect(lineup[0]).not.toHaveProperty(field);
  });

  it("is empty for a team without players", async () => {
    const id = await store.createCustomTeam({
      name: "Empty Team",
      roster: { lineup: [makePlayer()] },
    });
    await db.players.find({ selector: { teamId: id } }).remove();
    const { roster } = (await store.getCustomTeam(id))!;
    expect(roster).toMatchObject({ lineup: [], bench: [], pitchers: [] });
  });
});

describe("writePlayerRecords", () => {
  it("uses simple player IDs (not composite)", async () => {
    const teamId = await store.createCustomTeam({
      name: "Write Test Team",
      roster: { lineup: [makePlayer({ name: "Alice" })], bench: [], pitchers: [] },
    });
    const players = await fetchTeamPlayers(db, teamId);
    // IDs should be plain p_xxx IDs, not composite "${teamId}:${playerId}"
    for (const p of players) {
      expect(p.id).not.toContain(":");
      expect(p.id).toMatch(/^p_/);
    }
  });

  it("upserts player records and returns their IDs", async () => {
    const teamId = await store.createCustomTeam({
      name: "Upsert Team",
      roster: {
        lineup: [makePlayer({ name: "A" }), makePlayer({ name: "B" })],
        bench: [],
        pitchers: [],
      },
    });
    const roster = makeRoster({
      lineup: [makePlayer({ name: "C" }), makePlayer({ name: "D" })],
    });
    const writtenIds = await writePlayerRecords(db, teamId, roster);
    expect(writtenIds.size).toBe(2);
  });
});

describe("removeTeamPlayerRecords", () => {
  it("removes all player records for a team", async () => {
    const teamId = await store.createCustomTeam({
      name: "Remove Team",
      roster: {
        lineup: [makePlayer({ name: "A" }), makePlayer({ name: "B" })],
        bench: [],
        pitchers: [],
      },
    });
    await removeTeamPlayerRecords(db, teamId);
    const remaining = await fetchTeamPlayers(db, teamId);
    expect(remaining).toEqual([]);
  });

  it("only removes records not in exceptIds", async () => {
    const teamId = await store.createCustomTeam({
      name: "Partial Remove Team",
      roster: {
        lineup: [makePlayer({ name: "Keep" }), makePlayer({ name: "Remove" })],
        bench: [],
        pitchers: [],
      },
    });
    const players = await fetchTeamPlayers(db, teamId);
    const keepId = players.find((p) => p.name === "Keep")!.id;
    await removeTeamPlayerRecords(db, teamId, new Set([keepId]));
    const remaining = await fetchTeamPlayers(db, teamId);
    expect(remaining.length).toBe(1);
    expect(remaining[0].name).toBe("Keep");
  });
});
