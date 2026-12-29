import {
  keptSeasonGameIds,
  readSeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { moveOldGames } from "./moveOldGames";

const { carryOverAll, oldSave } = vi.hoisted(() => ({ carryOverAll: vi.fn(), oldSave: vi.fn() }));
vi.mock("@feat/gameplay/engineAdapter", () => ({ carryOverAll }));
vi.mock("@storage/db", () => ({
  getDb: async () => ({ saves: { findOne: () => ({ exec: oldSave }) } }),
}));
vi.mock("@feat/leagues/storage/seasonGameProgress");

describe("moveOldGames, some seconds after the app starts", () => {
  beforeEach(() => {
    carryOverAll.mockReset();
    oldSave.mockReset().mockResolvedValue(null);
    vi.mocked(keptSeasonGameIds).mockReturnValue([]);
  });

  it("moves them when there is an old save", async () => {
    oldSave.mockResolvedValue({ id: "save_1" });
    await moveOldGames();
    expect(carryOverAll).toHaveBeenCalledOnce();
  });

  it.each([
    ["moves an old league game", undefined, 1],
    ["leaves a league game that has moved", { stored: true }, 0],
  ])("%s", async (_, engineGame, times) => {
    vi.mocked(keptSeasonGameIds).mockReturnValue(["sg_1"]);
    vi.mocked(readSeasonGameProgress).mockReturnValue({ engineGame } as never);
    await moveOldGames();
    expect(carryOverAll).toHaveBeenCalledTimes(times);
  });

  it("doesn't load the engine when there is nothing to move", async () => {
    await moveOldGames();
    expect(carryOverAll).not.toHaveBeenCalled();
  });
});
