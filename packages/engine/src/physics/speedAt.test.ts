import { describe, expect, it } from "vitest";

import type { BallPath } from "../contract";
import { TICKS } from "./ball";
import { speedAt } from "./speedAt";

/** Falls at 6 m/s and goes on at 30, until it bounces up at 4 and goes on at 20. */
const path: BallPath = {
  startTick: 100,
  points: [
    [0, 0, 1.2, 0],
    [10, 0, 0, -6],
    [20, 0, 0.8, -10],
  ],
  lands: 10,
  leaves: null,
};

describe("the speed of a ball", () => {
  it("is the same in the first instant of its way as later", () => {
    for (const age of [0, 0.01, 0.3, 1, 7])
      expect(speedAt(path, 100 + age).z, `${age}`).toBeCloseTo((-6 / 10) * TICKS, 6);
  });

  it("isn't mixed across a bounce", () => {
    expect(speedAt(path, 110).y).toBeLessThan(-3);
    expect(speedAt(path, 110.01).y).toBeGreaterThan(0);
    expect(speedAt(path, 110.3).y).toBeGreaterThan(0);
  });
});
