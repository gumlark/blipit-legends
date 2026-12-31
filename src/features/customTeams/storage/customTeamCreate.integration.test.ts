import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { CreateCustomTeamInput } from "@storage/types";
import { makePlayer } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";

import { makeCustomTeamStore } from "./customTeamStore";

const makeInput = (overrides: Partial<CreateCustomTeamInput> = {}): CreateCustomTeamInput => ({
  name: "Test Team",
  roster: {
    lineup: [makePlayer()],
    bench: [],
    pitchers: [],
  },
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

describe("createCustomTeam", () => {
  it("persists a document with expected fields", async () => {
    const id = await store.createCustomTeam(
      makeInput({ name: "Rockets", city: "Houston", nickname: "Rox", slug: "rockets" }),
    );
    const doc = await db.teams.findOne(id).exec();
    expect(doc?.name).toBe("Rockets");
    expect(doc?.city).toBe("Houston");
    expect(doc?.nickname).toBe("Rox");
    expect(doc?.slug).toBe("rockets");
    expect(doc?.nameLowercase).toBe("rockets");
    expect(doc?.schemaVersion).toBe(1);
    expect(typeof doc?.createdAt).toBe("string");
    expect(typeof doc?.updatedAt).toBe("string");
  });

  it("uses provided id when given via meta", async () => {
    const id = await store.createCustomTeam(makeInput(), { id: "my-custom-id" });
    expect(id).toBe("my-custom-id");
    const doc = await db.teams.findOne("my-custom-id").exec();
    expect(doc).not.toBeNull();
  });

  it("trims team name whitespace", async () => {
    const id = await store.createCustomTeam(makeInput({ name: "  Padres  " }));
    const doc = await db.teams.findOne(id).exec();
    expect(doc?.name).toBe("Padres");
  });

  it.each<[string, Partial<CreateCustomTeamInput>, string]>([
    ["has no name", { name: "   " }, "name must be a non-empty string"],
    ["has no players", { roster: { lineup: [] } }, "roster.lineup must have at least 1 player"],
    ["has too long a short name", { abbreviation: "WXYZ" }, "abbreviation must be 2–3 characters"],
  ])("refuses a team that %s, and stores nothing", async (_, input, reason) => {
    await expect(store.createCustomTeam(makeInput(input))).rejects.toThrow(reason);
    expect(await db.teams.find().exec()).toEqual([]);
    expect(await db.players.find().exec()).toEqual([]);
  });

  it("stores bench and pitchers arrays", async () => {
    const bench = makePlayer({ name: "Bench Guy" });
    const pitcher = makePlayer({
      name: "Pitcher Joe",
      role: "pitcher",
      pitching: { velocity: 60, control: 55, movement: 40, stamina: 65 },
    });
    const id = await store.createCustomTeam(
      makeInput({ roster: { lineup: [makePlayer()], bench: [bench], pitchers: [pitcher] } }),
    );
    const team = await store.getCustomTeam(id);
    expect(team?.roster.bench ?? []).toHaveLength(1);
    expect(team?.roster.bench?.[0]?.name).toBe("Bench Guy");
    expect(team?.roster.pitchers).toHaveLength(1);
    expect(team?.roster.pitchers[0].name).toBe("Pitcher Joe");
  });

  it("players are stored in the players collection (no embedded roster)", async () => {
    const id = await store.createCustomTeam(
      makeInput({ roster: { lineup: [makePlayer()], bench: [], pitchers: [] } }),
    );
    const doc = await db.teams.findOne(id).exec();
    // In v1, TeamRecord has no embedded roster field.
    expect((doc?.toJSON() as Record<string, unknown>)["roster"]).toBeUndefined();
    // Player is in the players collection.
    const players = await db.players.find({ selector: { teamId: id } }).exec();
    expect(players).toHaveLength(1);
  });

  it("stores metadata fields", async () => {
    const id = await store.createCustomTeam(
      makeInput({ metadata: { notes: "note", tags: ["fast"], archived: false } }),
    );
    const doc = await db.teams.findOne(id).exec();
    const stored = doc?.toJSON() as unknown as { metadata: { notes: string; tags: string[] } };
    expect(stored.metadata.notes).toBe("note");
    expect(stored.metadata.tags).toEqual(["fast"]);
  });

  it("stores statsProfile when provided", async () => {
    const id = await store.createCustomTeam(makeInput({ statsProfile: "power" }));
    const doc = await db.teams.findOne(id).exec();
    expect(doc?.statsProfile).toBe("power");
  });
});

describe("createCustomTeam — fingerprint", () => {
  it("sets a fingerprint on create", async () => {
    const id = await store.createCustomTeam(makeInput({ name: "FP Team" }));
    const team = await store.getCustomTeam(id);
    expect(team?.fingerprint).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("createCustomTeam — name uniqueness", () => {
  it("throws when creating a team with the same name as an existing team", async () => {
    await store.createCustomTeam(makeInput({ name: "Duplicate Team" }));
    await expect(store.createCustomTeam(makeInput({ name: "Duplicate Team" }))).rejects.toThrow(
      "already exists",
    );
  });

  it("is case-insensitive for duplicate name check", async () => {
    await store.createCustomTeam(makeInput({ name: "Eagles" }));
    await expect(store.createCustomTeam(makeInput({ name: "eagles" }))).rejects.toThrow(
      "already exists",
    );
    await expect(store.createCustomTeam(makeInput({ name: "EAGLES" }))).rejects.toThrow(
      "already exists",
    );
  });

  it("allows two teams with different names", async () => {
    const id1 = await store.createCustomTeam(makeInput({ name: "Hawks" }));
    const id2 = await store.createCustomTeam(makeInput({ name: "Falcons" }));
    expect(id1).not.toBe(id2);
  });

  it("never replaces a generated team by another one with its name", async () => {
    const autogen = {
      version: 1 as const,
      theme: "classic" as const,
      parity: "balanced" as const,
      baseSeed: "seed:autogen:s1",
    };
    const firstId = await store.createCustomTeam(makeInput({ name: "Rockets", autogen }));

    await expect(
      store.createCustomTeam(
        makeInput({ name: "Rockets", autogen: { ...autogen, baseSeed: "seed:autogen:s2" } }),
      ),
    ).rejects.toThrow("already exists");
    expect((await store.getCustomTeam(firstId))?.roster.lineup).not.toHaveLength(0);
  });

  it("throws when a manual team already holds the name and the new team is autogen", async () => {
    // Manual team (no autogen marker) reserves the name
    await store.createCustomTeam(makeInput({ name: "Rockets" }));
    const autogenMarker = {
      version: 1 as const,
      theme: "classic" as const,
      parity: "balanced" as const,
      baseSeed: "seed:autogen:s1",
    };
    await expect(
      store.createCustomTeam(makeInput({ name: "Rockets", autogen: autogenMarker })),
    ).rejects.toThrow("already exists");
  });

  it("throws when an autogen team already holds the name and the new team is manual", async () => {
    const autogenMarker = {
      version: 1 as const,
      theme: "classic" as const,
      parity: "balanced" as const,
      baseSeed: "seed:autogen:s1",
    };
    await store.createCustomTeam(makeInput({ name: "Rockets", autogen: autogenMarker }));
    // Manual team (no autogen marker) tries to claim the same name
    await expect(store.createCustomTeam(makeInput({ name: "Rockets" }))).rejects.toThrow(
      "already exists",
    );
  });
});
