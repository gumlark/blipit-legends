import type { Launch, Triple } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { offSomething, onBat, onGround, takenIn } from "./touches";

type Flight = Extract<BallSegment, { kind: "flight" }>;
/** Straight on at one speed for a second. */
const flying = (velocity: Vec3, spin?: Vec3): Flight => ({
  t0: 0,
  t1: 1,
  kind: "flight",
  from: [0, 0, 0],
  to: velocity,
  accel: [0, 0, 0],
  spin,
});

describe("how a ball meets things", () => {
  it("comes down on the ground, and slides along it by its way and its spin", () => {
    expect(onGround(flying([3, -8, 4]))).toEqual({ speed: 8, slip: 5 });
    // Rolling already: its underside stands still on the ground.
    const { speed, slip } = onGround(flying([0, -2, -10], [-10 / 0.0368, 0, 0]));
    expect(speed).toBe(2);
    expect(slip).toBeCloseTo(0, 6);
    // Backspin digs in.
    expect(onGround(flying([0, -2, -10], [100, 0, 0])).slip).toBeGreaterThan(13);
  });

  it("knocks square against a wall, and only along one that it brushes", () => {
    const square = offSomething(flying([0, 0, -30]), flying([0, 0, 10]));
    expect(square.speed).toBeCloseTo(30);
    expect(square.slip).toBeCloseTo(0);
    const brushed = offSomething(flying([30, 0, -4]), flying([30, 0, 2]));
    expect(brushed.speed).toBeCloseTo(4);
    expect(brushed.slip).toBeCloseTo(30);
  });

  it("stays in a glove with all of its speed", () => {
    expect(takenIn(flying([0, 3, 40])).speed).toBeCloseTo(Math.hypot(3, 40));
    expect(offSomething(flying([0, 0, -30]), flying([0, 0, -30])).speed).toBe(0);
  });

  const launch = (point: Triple, normal: Triple): Launch => ({
    ...{ speed: 45, angle: 20, spray: 0 },
    bat: {
      direction: [1, 0, 0],
      pivot: [0, 1, 0],
      angularVelocity: [0, 0, 0],
      surfaceVelocity: [0, 0, -30],
      point,
      normal,
    },
  });
  const pitch = { velocity: [0, 0, 38] as Triple };

  it("adds up the ball and the bat, and says how far off the best spot it was", () => {
    const sweet = 0.7076 - 0.0165;
    const square = onBat(pitch, launch([sweet, 1, 0], [0, 0, -1]))!;
    expect(square.speed).toBeCloseTo(68);
    expect(square.slip).toBeCloseTo(0);
    expect(square.off).toBeCloseTo(0);
    const under = onBat(pitch, launch([sweet - 0.2, 1, 0], [0, 0.8, -0.6]))!;
    expect(under.speed).toBeCloseTo(0.6 * 68);
    expect(under.slip).toBeCloseTo(0.8 * 68);
    expect(under.off).toBeCloseTo(-0.2);
  });

  it("knows nothing about a bat that nobody measured", () => {
    expect(onBat(pitch, { speed: 40, angle: 10, spray: 0 })).toBeUndefined();
    expect(onBat({}, launch([0.7, 1, 0], [0, 0, -1]))).toBeUndefined();
    expect(onBat(pitch, null)).toBeUndefined();
  });
});
