import { describe, expect, it } from "vitest";

import type { PlayerRecord } from "@storage/types";
import { makePlayer } from "@test/helpers/customTeams";

import { assembleRoster } from "./customTeamPlayerDocs";

const record = (
  name: string,
  section: PlayerRecord["section"],
  orderIndex: number,
): PlayerRecord => ({
  ...makePlayer({ name }),
  teamId: "ct_a",
  section,
  orderIndex,
  schemaVersion: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("assembleRoster", () => {
  it("puts each player in their section, in the stored order", () => {
    const roster = assembleRoster([
      record("L1", "lineup", 1),
      record("P0", "pitchers", 0),
      record("B0", "bench", 0),
      record("L0", "lineup", 0),
    ]);
    expect(roster.lineup.map(({ name }) => name)).toEqual(["L0", "L1"]);
    expect(roster.bench?.map(({ name }) => name)).toEqual(["B0"]);
    expect(roster.pitchers.map(({ name }) => name)).toEqual(["P0"]);
  });

  it("has empty sections when a team has no players", () => {
    expect(assembleRoster([])).toEqual({ schemaVersion: 1, lineup: [], bench: [], pitchers: [] });
  });

  it("leaves out the fields that only the storage needs", () => {
    const stored = record("X", "lineup", 0);
    const { id, name, role, batting, position, handedness } = stored;
    const player = assembleRoster([stored]).lineup[0];
    expect(player).toEqual({ id, name, role, batting, position, handedness });
  });
});
