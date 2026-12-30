import { describe, expect, it } from "vitest";

import type { Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import type { BallSegment } from "../../timeline/types";
import { soilOf } from "./ballSoil";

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
  it("is none until it has hopped on the dirt, and more after each hop", () => {
    const ball = [flight(0, BAT, DIRT), flight(1, DIRT, low(1, 1.6)), flight(2, BAT, DIRT)];
    ball[1] = { ...flight(1, [0.8, 0.5, 1.2], low(1, 1.6)) };
    expect(soilOf(ball, 0.99)).toBe(0);
    const [once, twice] = [soilOf(ball, 1), soilOf(ball, 2)];
    expect(once).toBeGreaterThan(0.2);
    expect(twice).toBeGreaterThan(once);
    expect(soilOf(ball, 60)).toBeLessThanOrEqual(1);
    // Shown again from the start, it is clean again.
    expect(soilOf(ball, 0.5)).toBe(0);
  });
  it("is none on the grass, in the air or in a glove", () => {
    expect(soilOf([flight(0, BAT, GRASS), flight(1, GRASS, low(0, -82))], 9)).toBe(0);
    expect(soilOf([flight(0, BAT, [0, 1, 2])], 9)).toBe(0);
    expect(soilOf([{ t0: 0, t1: 9, kind: "held", by: "C", hand: "glove" }], 5)).toBe(0);
  });
  it("grows as the ball rolls, and with a way that grows while it is shown", () => {
    const ball: BallSegment[] = [flight(0, DIRT, low(3, 1.2))];
    expect(soilOf(ball, 0.5)).toBeGreaterThan(0);
    expect(soilOf(ball, 0.5)).toBeLessThan(soilOf(ball, 1));
    const before = soilOf(ball, 9);
    ball.push(flight(1, BAT, DIRT));
    expect(soilOf(ball, 9)).toBeGreaterThan(before);
  });
});
