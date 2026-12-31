import { describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { PlayerRecord, TeamRecord, TeamRoster } from "@storage/types";

import { assembleRoster, fetchTeamPlayers } from "./customTeamPlayerDocs";
import { populateRoster } from "./customTeamRosterPersistence";

vi.mock(import("./customTeamPlayerDocs"), () => ({
  fetchTeamPlayers: vi.fn(),
  assembleRoster: vi.fn(),
}));

describe("populateRoster", () => {
  it("adds the roster made of the team's own players, and keeps the rest of the team", async () => {
    const db = {} as BallgameDb;
    const team = { id: "owls", name: "Owls" } as TeamRecord;
    const players = [{ id: "ace" }] as PlayerRecord[];
    const roster: TeamRoster = { schemaVersion: 1, lineup: [], bench: [], pitchers: [] };
    vi.mocked(fetchTeamPlayers).mockResolvedValue(players);
    vi.mocked(assembleRoster).mockReturnValue(roster);

    expect(await populateRoster(db, team)).toEqual({ id: "owls", name: "Owls", roster });
    expect(fetchTeamPlayers).toHaveBeenCalledExactlyOnceWith(db, "owls");
    expect(assembleRoster).toHaveBeenCalledExactlyOnceWith(players);
  });
});
