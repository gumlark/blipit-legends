import { readStored } from "@feat/league/utils/seasonLock";
import {
  readSeasonGameProgress,
  type SeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mayReplayLeftGame, mayReplayLeftGames } from "./leftGames";

vi.mock("@storage/db", () => ({ getDb: vi.fn().mockResolvedValue({}) }));
vi.mock("@feat/league/utils/seasonLock", () => ({ readStored: vi.fn() }));
vi.mock("@feat/leagues/storage/seasonGameProgress", () => ({
  readSeasonGameProgress: vi.fn(),
  pitchOf: (progress: SeasonGameProgress) => progress.stateSnapshot.state.pitchKey,
}));

const mine = { seasonId: "s_1", userSeasonTeamId: "mine" };
const game = (id: string, home: string, status = "scheduled") => ({
  id,
  gameDay: 0,
  status,
  homeSeasonTeamId: home,
  awaySeasonTeamId: "other",
});

describe("mayReplayLeftGames", () => {
  const ask = vi.fn();
  const progress = (pitchKey: number) =>
    ({ stateSnapshot: { state: { pitchKey } } }) as SeasonGameProgress;
  const left = (...ids: string[]) =>
    vi
      .mocked(readSeasonGameProgress)
      .mockImplementation((id) => (ids.includes(id) ? progress(4) : null));

  beforeEach(() => {
    ask.mockReset().mockResolvedValue(false);
    vi.mocked(readStored).mockResolvedValue([
      game("sg_mine", "mine"),
      { ...game("sg_later", "mine"), gameDay: 1 },
      game("sg_z", "z"),
      game("sg_a", "a"),
      game("sg_b", "b"),
      game("sg_done", "c", "completed"),
    ]);
  });
  afterEach(() => vi.clearAllMocks());

  it("asks nothing when no game that would be simulated was left", async () => {
    left("sg_mine", "sg_done", "sg_z");
    expect(await mayReplayLeftGames(mine, ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks before games that were left are played again", async () => {
    left("sg_a", "sg_b");
    expect(await mayReplayLeftGames(mine, ask)).toBe(false);
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("2 league games") }),
    );
    ask.mockResolvedValue(true);
    expect(await mayReplayLeftGames({ seasonId: "s_1", userSeasonTeamId: null }, ask)).toBe(true);
  });

  it("asks about every playoff game of the day of the player's next one, but not later", async () => {
    vi.mocked(readStored).mockResolvedValue([
      game("s_1:east-semi1:1", "mine"),
      game("s_1:west-semi1:1", "a"),
      { ...game("s_1:west-semi1:2", "a"), gameDay: 1 },
    ]);
    left("s_1:east-semi1:1", "s_1:west-semi1:1", "s_1:west-semi1:2");
    expect(await mayReplayLeftGames({ ...mine, withPlayoffs: true }, ask)).toBe(false);
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("You left a league game") }),
    );
  });

  it("includes the player's own game when that is simulated, and what follows it", async () => {
    left("sg_mine", "sg_later", "sg_z");
    await mayReplayLeftGames({ ...mine, ownGameId: "sg_mine" }, ask);
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("2 league games") }),
    );
  });

  it("does not authorize another day if the season advanced in another tab", async () => {
    left("sg_a");
    ask.mockImplementationOnce(async () => {
      vi.mocked(readStored).mockResolvedValue([game("sg_a", "a"), game("sg_c", "c")]);
      return true;
    });
    await expect(mayReplayLeftGames(mine, ask)).rejects.toThrow(/games changed/);
  });

  it("stops if the games left change while the question is open", async () => {
    left("sg_a");
    ask.mockImplementationOnce(async () => {
      left("sg_b");
      return true;
    });
    await expect(mayReplayLeftGames(mine, ask)).rejects.toThrow(/games changed/);
  });

  it("does not simulate if a game has moved on while the player was deciding", async () => {
    left("sg_a");
    ask.mockImplementationOnce(async () => {
      vi.mocked(readSeasonGameProgress).mockReturnValue(progress(5));
      return true;
    });
    await expect(mayReplayLeftGame("sg_a", ask)).rejects.toThrow(/games changed/);
  });

  it("asks about a single game only when that one was left", async () => {
    left("sg_a");
    expect(await mayReplayLeftGame("sg_b", ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
    expect(await mayReplayLeftGame("sg_a", ask)).toBe(false);
    expect(ask).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("a league game partway") }),
    );
  });

  it("doesn't stand in the way when the games can't be read", async () => {
    vi.mocked(readStored).mockRejectedValue(new Error("no database"));
    expect(await mayReplayLeftGames({ seasonId: "s_1", userSeasonTeamId: null }, ask)).toBe(true);
  });
});
