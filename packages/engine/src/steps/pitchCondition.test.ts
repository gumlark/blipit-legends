import { describe, expect, it, vi } from "vitest";

import type { Player } from "../contract";
import { drawNormal } from "../random";
import { looksAtPitcher, pitchingToday } from "./pitchCondition";

vi.mock(
  "../random",
  () =>
    ({
      drawNormal: vi.fn<typeof drawNormal>(),
    }) satisfies Pick<typeof import("../random"), "drawNormal">,
);

describe("a pitcher's day", () => {
  it("uses a game and pitcher key and bounds the change to the arm, leaving the roster alone", () => {
    const player = {
      id: "away-5",
      name: "Starter",
      bats: "L",
      throws: "R",
      ratings: {
        velocity: 3,
        movement: 4,
        control: 8,
        power: 0,
        contact: 0,
        speed: 0,
        fielding: 0,
        stamina: 2,
      },
    } satisfies Player;
    const draw = vi.mocked(drawNormal);
    draw.mockReturnValue(0);
    expect(pitchingToday(14, player)).toEqual({ arm: player.ratings, movement: 4 });
    expect(draw).toHaveBeenCalledWith(14, ["pitcherForm", "away-5"]);
    draw.mockReturnValue(2);
    const good = pitchingToday(14, player);
    draw.mockReturnValue(5);
    expect(pitchingToday(14, player)).toEqual(good);
    draw.mockReturnValue(-5);
    const bad = pitchingToday(14, player);
    for (const rating of ["velocity", "control"] as const) {
      expect(good.arm[rating]).toBeGreaterThan(player.ratings[rating]);
      expect(good.arm[rating] + bad.arm[rating]).toBe(2 * player.ratings[rating]);
    }
    expect(good.arm.stamina).toBe(bad.arm.stamina);
    expect(good.arm.movement).toBe(player.ratings.movement);
    expect(good.movement).toBeGreaterThan(player.ratings.movement);
    expect(good.movement + bad.movement).toBe(2 * player.ratings.movement);
    expect(player.ratings.control).toBe(8);
  });
  it("requires both a trip through the order and a previous turn by this hitter", () => {
    const looks = (battersFaced: number, turns: number) =>
      looksAtPitcher({ battersFaced }, { turns, lineupSize: 9 });
    expect([8, 9, 17, 18, 40].map((n) => looks(n, 4))).toEqual([0, 1, 1, 2, 2]);
    expect(looks(19, 0)).toBe(0);
    expect(looks(19, 1)).toBe(1);
    expect(looks(0, 3)).toBe(0);
  });
});
