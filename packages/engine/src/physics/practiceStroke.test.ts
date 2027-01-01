import { describe, expect, it } from "vitest";

import { practiceStroke, type PracticeStrokeRow } from "./practiceStroke";
import type { SwingBy } from "./swing";

// SWINGS.middle in scene3d/src/motion/swings/data.json at 3c13fb8a4.
// The two adjacent 60 Hz poses straddle zero. Interpolate as in blendPoses,
// then take the endpoints 70 mm below and 790 mm above the lower grip.
const middle = [
  [-2, [0.15404764, 0.91448353, 0.30328578], [0.08140134, 0.6753371, 1.12616578]],
  [0, [0.15192635, 0.91334394, 0.29733939], [0.15336589, 0.68517585, 1.12651805]],
  [2, [0.14968716, 0.9121828, 0.29204835], [0.22836247, 0.69731756, 1.12104963]],
] as const;
const by: SwingBy = {
  side: "R",
  byHand: true,
  strategy: "balanced",
  protect: false,
  strikes: 0,
  batter: {
    contact: 0,
    power: 0,
    speed: 0,
    stamina: 0,
    velocity: 0,
    control: 0,
    movement: 0,
    fielding: 0,
  },
};
const cut = { swing: true, at: 0.4, aim: { x: 0, y: 0 } } as const;

describe("approved middle stroke in batting practice", () => {
  it("keeps the original time, bat axis and pivot motion in field units", () => {
    const plan = practiceStroke(middle);
    const path = plan({}, by, cut)!;
    expect(path.map(({ offset, duration }) => [offset, duration])).toEqual([
      [-0.002, 0.002],
      [0, 0.002],
    ]);
    const before = path[0]!;
    const at = path[1]!;
    expect(at.direction.x).toBeCloseTo(0.82917866 / 0.86, 6);
    expect(at.direction.y).toBeCloseTo(-0.22816809 / 0.86, 6);
    expect(at.direction.z).toBeCloseTo(-0.00143954 / 0.86, 6);
    for (const axis of ["x", "y", "z"] as const) {
      expect(before.pivot[axis] + 0.002 * before.velocity[axis]).toBeCloseTo(at.pivot[axis], 10);
    }
    expect(at.angularVelocity.y).toBeGreaterThan(0);
    // The solver applies the player's timing exactly once, outside this plan.
    expect(plan({}, by, { ...cut, at: 0.48 })).toEqual(path);
  });

  it("places the barrel on the hitter's aim and reflects the turn as well as the hands", () => {
    const plan = practiceStroke(middle);
    const answer = { ...cut, aim: { x: 0.5, y: 1 }, shape: { loft: -10 } };
    const right = plan({ heightCm: 180 }, by, answer)![1]!;
    const left = plan({ heightCm: 180 }, { ...by, side: "L" }, answer)![1]!;
    for (const { pivot, direction } of [right, left]) {
      expect(pivot.x + 0.6735 * direction.x).toBeCloseTo(0.12635, 10);
      expect(pivot.y + 0.6735 * direction.y).toBeCloseTo(0.9998, 10);
      expect(pivot.z + 0.6735 * direction.z).toBeCloseTo(-0.5, 10);
    }
    for (const key of ["direction", "velocity"] as const) {
      expect(left[key]).toEqual({ ...right[key], x: -right[key].x });
    }
    const { x, y, z } = right.angularVelocity;
    expect(left.angularVelocity).toEqual({ x, y: -y, z: -z });
  });

  it("tilts a translating bat in degrees without adding spin or changing speed", () => {
    const plan = practiceStroke([
      [-2, [0, 0, 0], [0, 0, 0.86]],
      [0, [0.02, 0, 0], [0.02, 0, 0.86]],
    ]);
    for (const loft of [-10, 0, 5]) {
      const { velocity, angularVelocity } = plan({}, by, { ...cut, shape: { loft } })![0]!;
      expect(velocity.y).toBeCloseTo(10 * Math.sin((loft * Math.PI) / 180), 10);
      expect(velocity.z).toBeCloseTo(-10 * Math.cos((loft * Math.PI) / 180), 10);
      expect(Math.hypot(angularVelocity.x, angularVelocity.y, angularVelocity.z)).toBe(0);
    }
  });

  it("rejects an unusable recording before a pitch is thrown", () => {
    const [first, zero, last] = middle;
    const bad: PracticeStrokeRow[][] = [
      [first, last],
      [zero],
      [zero, zero],
      [zero, first],
      [zero, [2, last[1], last[1]]],
      [zero, [NaN, last[1], last[2]]],
      [zero, [2, zero[2], zero[1]]],
    ];
    for (const rows of bad) expect(() => practiceStroke(rows)).toThrow(RangeError);
  });
});
