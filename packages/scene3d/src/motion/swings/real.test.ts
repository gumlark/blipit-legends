import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Vec3 } from "../../field/geometry";
import { leanInto } from "../reach";
import type { MotionParams } from "../types";
import {
  barrelOf,
  dropRealSwings,
  learnedSwing,
  loadRealSwings,
  swingMeets,
  swungByForce,
} from "./real";

vi.mock(import("../reach"), () => ({
  leanInto: vi.fn<typeof leanInto>((pose) => pose),
}));

const impact = {
  pivot: [0, 0.6, 0.1],
  direction: [0, 0, 1],
  omega: [0, -30, 0],
  gripOffset: 0.1,
} as const;

describe("learned swing samples", () => {
  beforeEach(loadRealSwings);
  afterEach(dropRealSwings);

  it("keeps the recorded pose when the bat or optional table is missing", () => {
    const target = swingMeets().middle;
    const today = learnedSwing(-0.1, target);
    expect(swungByForce(today, 0, target, { side: "R" })).toBe(today);
    dropRealSwings();
    expect(swungByForce(today, 0, target, { side: "R", impact })).toBe(today);
  });

  it("keeps the recorded pose outside the learned interval", () => {
    const target = swingMeets().middle;
    const today = learnedSwing(0, target);
    const params: MotionParams = { side: "R", impact };
    for (const t of [-0.32, 0.27]) expect(swungByForce(today, t, target, params)).toBe(today);
    expect(swungByForce(today, -0.28, target, params).learned).toBeCloseTo(0.5);
    expect(swungByForce(today, -0.32 + 35 / 60 - 0.1, target, params).learned).toBeCloseTo(0.5);
  });

  it("plans both arms once per impact, even when replay runs backwards", () => {
    const target = swingMeets().outside;
    const today = learnedSwing(0, target);
    const plan = vi.mocked(leanInto).mockClear();
    const params: MotionParams = { side: "R", impact };
    for (const t of [0.12, 0, -0.05]) swungByForce(today, t, target, params);
    expect(plan.mock.calls.map(([, side]) => side)).toEqual(["l", "r"]);
    const next = swungByForce(today, 0, target, {
      ...params,
      impact: { ...impact, pivot: [0.15, 0.6, 0.1] },
    });
    expect(plan).toHaveBeenCalledTimes(4);
    expect(barrelOf(next)[0]).toBeCloseTo(0.15, 5);
  });

  it("leaves the top hand free after its recorded release", () => {
    const { middle, low } = swingMeets();
    const { handL, handR } = learnedSwing(0.16, [middle[0], low[1], middle[2]]);
    expect(Math.hypot(...handR.map((v, i) => v - handL[i]))).toBeGreaterThan(0.3);
  });

  it("uses the approved middle sample at its own target", () => {
    const target = swingMeets().middle;
    expect(barrelOf(learnedSwing(0, target))).toEqual(target);
  });

  it("uses a baked corner when present without changing the four axis swings", async () => {
    const { middle, high, low, inside, outside } = swingMeets();
    const lowAway: Vec3 = [middle[0], low[1], outside[2]];
    const highIn: Vec3 = [middle[0], high[1], inside[2]];
    const other: Vec3 = [middle[0], high[1], outside[2]];
    const fallback = learnedSwing(0, other);
    const ordinary = learnedSwing(0, [middle[0], low[1], middle[2]]);
    vi.doMock(import("./data.json"), async (original) => {
      const { default: data } = await original();
      return {
        default: {
          ...data,
          SWINGS: { ...data.SWINGS, lowOutside: data.SWINGS.high, highInside: data.SWINGS.low },
        },
      };
    });
    try {
      await loadRealSwings();
      expect(barrelOf(learnedSwing(0, lowAway))).toEqual(high);
      expect(barrelOf(learnedSwing(0, highIn))).toEqual(low);
      expect(learnedSwing(0, other)).toEqual(fallback);
      expect(learnedSwing(0, [middle[0], low[1], middle[2]])).toEqual(ordinary);
    } finally {
      vi.doUnmock("./data.json");
    }
  });

  it("draws each learned swing where it meets its own ball", () => {
    const { middle, ...others } = swingMeets();
    for (const [name, meet] of Object.entries(others)) {
      // Off the middle one way only: by height for high and low, toward or away for the others.
      const target: Vec3 = name === "high" || name === "low" ? [middle[0], meet[1], middle[2]] : [middle[0], middle[1], meet[2]]; // prettier-ignore
      const barrel = barrelOf(learnedSwing(0, target));
      expect(Math.hypot(barrel[1] - target[1], barrel[2] - target[2]), name).toBeLessThan(0.04);
    }
  });
});
