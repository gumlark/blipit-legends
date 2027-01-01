import { populateRoster } from "@feat/customTeams/storage/customTeamRosterPersistence";
import type { SeasonTeamRecord } from "@feat/league/storage/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import { loadSeasonTeamRoster } from "./loadSeasonTeamRoster";

vi.mock(import("@feat/customTeams/storage/customTeamRosterPersistence"), () => ({
  populateRoster: vi.fn(),
}));

const owls = makeTeam({ id: "owls", name: "Owls" });
const findOne = vi.fn((id: string) => ({
  exec: async () => (id === "owls" ? { toJSON: () => owls } : null),
}));
const db = { teams: { findOne } } as unknown as BallgameDb;

const entry = (customTeamId: string, rosterSnapshot: Record<string, unknown>) =>
  ({ id: "st_1", customTeamId, rosterSnapshot }) as SeasonTeamRecord;

describe("loadSeasonTeamRoster", () => {
  beforeEach(() => vi.clearAllMocks());

  it("takes the players that the season locked in, also of a deleted team", async () => {
    const lineup = [makePlayer()];
    const pitchers = [makePlayer({ role: "pitcher" })];
    const team = await loadSeasonTeamRoster(
      db,
      entry("gone", { name: "Old Owls", city: "Reno", lineup, pitchers }),
    );
    expect(team).toEqual({
      id: "gone",
      name: "Old Owls",
      city: "Reno",
      roster: { schemaVersion: 1, lineup, bench: [], pitchers },
    });
    expect(findOne).not.toHaveBeenCalled();
  });

  it.each([
    ["no players", {}],
    ["no pitchers", { lineup: [makePlayer()], pitchers: [] }],
  ])("takes the team as it is now when the season has %s", async (_, snapshot) => {
    const now = makeTeam({ id: "owls" });
    vi.mocked(populateRoster).mockResolvedValue(now);
    expect(await loadSeasonTeamRoster(db, entry("owls", snapshot))).toBe(now);
    expect(populateRoster).toHaveBeenCalledExactlyOnceWith(db, owls);
  });

  it("is null when neither is left", async () => {
    expect(await loadSeasonTeamRoster(db, entry("gone", {}))).toBeNull();
  });
});
