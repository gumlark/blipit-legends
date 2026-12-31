import { describe, expect, it } from "vitest";

import type { BallSegment } from "../../timeline/types";
import { grassTrail, layTrail, RISE, trailOf } from "./trail";

const rolling: BallSegment[] = [
  { t0: 0, t1: 2, kind: "roll", from: [0, 0.037, 0], to: [10, 0.037, 0] },
  { t0: 2, t1: 9, kind: "dead", at: [10, 0.037, 0] },
];

describe("the trail that a ball leaves in the grass", () => {
  it("lies flattest just behind the ball and has risen after a few seconds", () => {
    const trail = trailOf(rolling, 1.5);
    const near = trail[0]!;
    expect(near[2]).toBe(1);
    const presses = trail.map(([, , press]) => press);
    expect(presses).toEqual([...presses].sort((a, b) => b - a));
    expect(presses.at(-1)).toBeLessThan(0.7);
    expect(trailOf(rolling, 2 + RISE + 0.1).every(([x]) => x === 10)).toBe(true);
  });

  it("stays where it was laid from one picture to the next", () => {
    const at = (time: number) => trailOf(rolling, time).map(([x]) => x.toFixed(4));
    const later = at(1.51);
    for (const x of at(1.5).slice(1, 8)) expect(later).toContain(x);
  });

  it("stays where a roll ended in a glove", () => {
    const caught: BallSegment[] = [
      { t0: 0, t1: 1.01, kind: "roll", from: [0, 0.037, 0], to: [10, 0.037, 0] },
      { t0: 1.01, t1: 9, kind: "held", by: "SS", hand: "glove" },
    ];
    expect(Math.max(...trailOf(caught, 1.02).map(([x]) => x))).toBeGreaterThan(9.99);
  });

  it("is not laid by a ball in the air or in a glove", () => {
    const high: BallSegment[] = [{ t0: 0, t1: 2, kind: "roll", from: [0, 3, 0], to: [10, 3, 0] }];
    expect(trailOf(high, 1)).toEqual([]);
    const held: BallSegment[] = [{ t0: 0, t1: 2, kind: "held", by: "SS", hand: "glove" }];
    expect(trailOf(held, 1)).toEqual([]);
  });

  it("boxes in what it lays for the lawn, and clears it", () => {
    layTrail(rolling, 1);
    expect(grassTrail.grassTrailCount.value).toBeGreaterThan(5);
    const { x, y, z, w } = grassTrail.grassTrailBox.value;
    expect([x < 1, y < 0, z > 7, w > 0]).toEqual([true, true, true, true]);
    layTrail([], 1);
    expect(grassTrail.grassTrailCount.value).toBe(0);
  });
});
