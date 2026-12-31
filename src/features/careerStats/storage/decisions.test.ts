import type { TeamGame } from "@blipit/league";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";

import { withDecisions } from "./decisions";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));

const pitched = (gameId: string, playerId: string, outsPitched: number, runsAllowed: number) => ({
  toJSON: () => ({ gameId, playerId, outsPitched, runsAllowed }),
});
const find = vi.fn(() => ({
  exec: async () => [pitched("sg_1", "ace", 27, 0), pitched("sg_1", "foe", 24, 1)],
}));

/** The home team won it 1-0. */
const game = (rest: Partial<TeamGame> = {}): TeamGame => ({
  ...{ id: "sg_1", kind: "season", seasonId: "s_1", gameDay: 0, playedAt: 1 },
  ...{ runsFor: 1, runsAgainst: 0, isForfeit: false, decision: null },
  boxscore: {
    lineScore: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [1, 0, 0, 0, 0, 0, 0, 0],
    ],
    pitchers: [["foe"], ["ace"]],
  },
  ...rest,
});

describe("withDecisions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDb).mockResolvedValue({ pitcherGameStats: { find } } as unknown as BallgameDb);
  });

  it("works out who won and lost from the line score and everyone who pitched", async () => {
    const [decided] = await withDecisions([game()], new Set(["sg_1"]));
    expect(decided.decision).toEqual({ winnerId: "ace", loserId: "foe" });
    expect(find).toHaveBeenCalledExactlyOnceWith({ selector: { gameId: { $in: ["sg_1"] } } });
  });

  it("reads nothing for games that are decided, not asked for or without a box score", async () => {
    const decision = { winnerId: "a", loserId: "b" };
    const games = [game({ decision }), game({ id: "sg_2" }), game({ id: "sg_3", boxscore: null })];
    expect(await withDecisions(games, new Set(["sg_1", "sg_3"]))).toBe(games);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("leaves a game open whose box score doesn't say enough", async () => {
    const [open] = await withDecisions([game({ boxscore: { innings: 9 } })], new Set(["sg_1"]));
    expect(open.decision).toBeNull();
  });
});
