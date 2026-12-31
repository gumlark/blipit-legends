import { describe, expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { BALL_RADIUS } from "../field/geometry";
import { marksOf, soilOf } from "./ballSoil";
import type { BallSegment } from "./types";

const low = (x: number, z: number): Vec3 => [x, BALL_RADIUS, z];
const flight = (t0: number, from: Vec3, to: Vec3): BallSegment => ({
  t0,
  t1: t0 + 1,
  kind: "flight",
  from,
  to,
  accel: [0, -9.8, 0],
});
const BAT: Vec3 = [0, 1, 0];
const [DIRT, GRASS] = [low(0.8, 1.2), low(0, -80)];

describe("the dirt on a ball", () => {
  it("is none until it has hopped on the dirt, and more after each hop, not on the way", () => {
    const [second, third] = [low(1.5, 1.2), low(2, 1.2)];
    const ball = [flight(0, BAT, DIRT), flight(1, DIRT, second), flight(2, second, third)];
    expect(soilOf(ball, 0.99)).toBe(0);
    const once = soilOf(ball, 1);
    expect(once).toBeGreaterThan(0.2);
    expect(soilOf(ball, 1.9)).toBe(once);
    expect(soilOf(ball, 2)).toBeCloseTo(2 * once);
    expect(soilOf(ball, 60)).toBeLessThanOrEqual(1);
    // Shown again from the start, it is clean again.
    expect(soilOf(ball, 0.5)).toBe(0);
  });
  it("counts a landing once that was recorded in pieces", () => {
    const near: Vec3 = [0.8, BALL_RADIUS + 0.015, 1.2];
    const down = { accel: [0, -9.8, 0] as const, kind: "flight" as const, continuation: true };
    const ball: BallSegment[] = [
      { ...down, t0: 0, t1: 0.1, from: [0.8, 0.5, 1.2], to: near },
      { ...down, t0: 0.1, t1: 0.103, from: near, to: DIRT },
      flight(0.103, DIRT, low(1.5, 1.2)),
    ];
    expect(soilOf(ball, 0.1)).toBe(0);
    expect(soilOf(ball, 0.2)).toBeCloseTo(soilOf([flight(0, BAT, DIRT)], 1));
  });
  it("is none on the grass, in the air or in a glove", () => {
    expect(soilOf([flight(0, BAT, GRASS), flight(1, GRASS, low(0, -82))], 9)).toBe(0);
    expect(soilOf([flight(0, BAT, [0, 1, 2])], 9)).toBe(0);
    expect(soilOf([{ t0: 0, t1: 9, kind: "held", by: "C", hand: "glove" }], 5)).toBe(0);
  });
  it("comes with wear, which the grass leaves too, a little less than the dirt", () => {
    const wear = (spot: Vec3, t = 1) => marksOf([flight(0, BAT, spot)], t).wear;
    expect(wear(GRASS, 0.9)).toBe(0);
    expect(wear(GRASS)).toBeGreaterThan(0.2);
    expect(wear(GRASS)).toBeLessThan(wear(DIRT));
    expect(marksOf([{ t0: 0, t1: 9, kind: "held", by: "P", hand: "glove" }], 5).wear).toBe(0);
  });
  it("grows as the ball rolls, stays when it is picked up, and starts from what it is given", () => {
    const roll: BallSegment = { t0: 0, t1: 1, kind: "roll", from: DIRT, to: low(3, 1.2) };
    const held: BallSegment = { t0: 1, t1: 2, kind: "held", by: "C", hand: "glove" };
    const ball = [roll, held, { ...held, t0: 2, t1: 3, soil: 0 }];
    expect(soilOf(ball, 0.5)).toBeGreaterThan(0);
    expect(soilOf(ball, 0.5)).toBeLessThan(soilOf(ball, 1));
    expect(soilOf(ball, 1.5)).toBe(soilOf(ball, 1));
    expect(soilOf(ball, 2)).toBe(0);
    expect(soilOf([{ t0: 0, t1: 9, kind: "dead", at: DIRT, soil: 0.6 }], 1)).toBe(0.6);
  });
});
