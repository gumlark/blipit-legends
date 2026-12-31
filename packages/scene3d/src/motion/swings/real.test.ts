import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Vec3 } from "../../field/geometry";
import type { MotionParams } from "../types";
import {
  barrelOf,
  dropRealSwings,
  learnedSwing,
  loadRealSwings,
  swingMeets,
  swungByForce,
} from "./real";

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

  it("uses the approved middle sample at its own target", () => {
    const target = swingMeets().middle;
    expect(barrelOf(learnedSwing(0, target))).toEqual(target);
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
