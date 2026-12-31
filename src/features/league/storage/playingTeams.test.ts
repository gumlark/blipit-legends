import type { SeasonRecord } from "@feat/league/storage/types";
import { readStored } from "@feat/league/utils/seasonLock";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { makeTeam } from "@test/helpers/customTeams";

import { findPlayingTeams } from "./playingTeams";
import { storedTeams } from "./storedTeams";

vi.mock(import("@feat/league/utils/seasonLock"), () => ({ readStored: vi.fn() }));
vi.mock(import("./storedTeams"), () => ({ storedTeams: vi.fn() }));

const db = { seasons: "seasons" } as unknown as BallgameDb;
const coast: Partial<SeasonRecord> = {
  id: "s_1",
  name: "Coast League",
  status: "active",
  leagues: [{ id: "lg", name: "League", teamIds: ["owls", "gone", "kings"], dhEnabled: true }],
};

describe("findPlayingTeams", () => {
  beforeEach(() => {
    vi.mocked(readStored).mockResolvedValue([coast]);
    const owls = makeTeam({ id: "owls", city: "Reno", name: "Owls" });
    vi.mocked(storedTeams).mockResolvedValue(new Map([["owls", owls]]));
  });

  it("finds nothing among free teams, looking at the active seasons on the disk", async () => {
    expect(await findPlayingTeams(db, ["suns"])).toEqual({ playingIds: [], problem: null });
    expect(readStored).toHaveBeenCalledWith(db.seasons, { status: "active" });
  });

  it("names those that are playing and their league, also a deleted team", async () => {
    const { playingIds, problem } = await findPlayingTeams(db, ["suns", "owls", "gone"]);
    expect(playingIds).toEqual(["owls", "gone"]);
    expect(problem).toContain("Reno Owls and A deleted team (Coast League)");
  });
});
