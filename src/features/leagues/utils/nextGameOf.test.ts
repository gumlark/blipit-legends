import type { SeasonGameRecord } from "@feat/league/storage/types";
import { describe, expect, it } from "vitest";

import { nextGameOf } from "./nextGameOf";

const makeGame = (id: string, gameDay: number, overrides: Partial<SeasonGameRecord> = {}) =>
  ({
    ...{ id, gameDay, status: "scheduled", homeSeasonTeamId: "a", awaySeasonTeamId: "b" },
    ...overrides,
  }) as SeasonGameRecord;

describe("nextGameOf", () => {
  it("finds the first game, at home or away, that isn't over", () => {
    const games = [
      makeGame("sg_4", 5),
      makeGame("sg_3", 3, { homeSeasonTeamId: "c", awaySeasonTeamId: "a" }),
      makeGame("sg_2", 2, { homeSeasonTeamId: "c" }),
      makeGame("sg_1", 1, { status: "completed" }),
    ];
    expect(nextGameOf(games, "a")?.id).toBe("sg_3");
    expect(nextGameOf(games, "b")?.id).toBe("sg_2");
  });

  it("counts a game that was claimed but not finished", () => {
    const games = [makeGame("sg_2", 2), makeGame("sg_1", 1, { status: "in_progress" })];
    expect(nextGameOf(games, "a")?.id).toBe("sg_1");
  });

  it("leaves out the playoffs, which have their own place on the page", () => {
    expect(nextGameOf([makeGame("s_1:final:1", 14)], "a")).toBeNull();
  });
});
