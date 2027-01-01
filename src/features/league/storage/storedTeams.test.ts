import { readStored } from "@feat/league/utils/seasonLock";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import { storedRosters, storedTeamIds, storedTeams } from "./storedTeams";

vi.mock(import("@feat/league/utils/seasonLock"), () => ({ readStored: vi.fn() }));

const db = { teams: "teams", players: "players" } as unknown as BallgameDb;

describe("what is stored of the teams of a season", () => {
  beforeEach(() => vi.clearAllMocks());

  it("has only the teams that are still there, read from the disk, each asked for once", async () => {
    const owls = makeTeam({ id: "owls" });
    vi.mocked(readStored).mockResolvedValue([owls]);
    expect(await storedTeams(db, ["owls", "gone", "owls"])).toEqual(new Map([["owls", owls]]));
    expect(await storedTeamIds(db, ["owls", "gone"])).toEqual(new Set(["owls"]));
    const selector = { id: { $in: ["owls", "gone"] } };
    expect(vi.mocked(readStored).mock.calls).toEqual([
      [db.teams, selector],
      [db.teams, selector],
    ]);
  });

  it("has each team's players in their places, and an empty roster without any", async () => {
    const stored = (id: string, teamId: string, section: string, orderIndex: number) => ({
      ...makePlayer({ id, name: id }),
      ...{ teamId, section, orderIndex, schemaVersion: 1 },
      ...{ _deleted: false, _rev: "1-x", _meta: { lwt: 1 }, _attachments: {} },
    });
    vi.mocked(readStored).mockResolvedValue([
      stored("second", "owls", "lineup", 1),
      stored("first", "owls", "lineup", 0),
      stored("sub", "owls", "bench", 0),
      stored("other", "suns", "lineup", 0),
    ]);
    const rosters = await storedRosters(db, ["owls", "suns", "empty"]);
    expect(readStored).toHaveBeenCalledExactlyOnceWith(db.players, {
      teamId: { $in: ["owls", "suns", "empty"] },
    });
    const owls = rosters.get("owls")!;
    expect(owls.lineup.map(({ id }) => id)).toEqual(["first", "second"]);
    expect(owls.bench!.map(({ id }) => id)).toEqual(["sub"]);
    expect(rosters.get("suns")!.lineup).toHaveLength(1);
    expect(rosters.get("empty")).toMatchObject({ lineup: [], bench: [], pitchers: [] });
    // A season keeps a copy, and the database's own fields have no place in it.
    expect(Object.keys(owls.lineup[0]).filter((key) => key.startsWith("_"))).toEqual([]);
  });
});
