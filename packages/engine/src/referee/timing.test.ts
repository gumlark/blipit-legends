import { describe, expect, it } from "vitest";

import type { BallPath, FielderNow } from "../contract";
import { reception } from "./timing";

describe("reception", () => {
  const second = { spot: "2B", x: 0.5, z: -30, vx: 0, vz: 0, busyUntil: 0 } as FielderNow;
  /** A ball that a first glove lets go at `startTick`, right beside a second one. */
  const loose = (startTick: number): BallPath => ({
    startTick,
    points: [
      [0, 0, 1, -30],
      [20, 4, 0.1, -30],
    ],
    lands: 20,
    leaves: null,
  });
  const taken = (startTick: number, tick: number, tipped = true) =>
    tick - 1 + reception(loose(startTick), tick, second, [0.5, -30], 1.5, 2.4, null, tipped);

  it.each([10, 10.3, 10.95, 11])(
    "isn't before the ball has left the first glove at %f",
    (start) => {
      expect(taken(start, 11)).toBeCloseTo(start, 8);
    },
  );

  it("is at the start of the tick for a ball that was free and close already", () => {
    expect(taken(9.4, 11)).toBe(10);
    expect(taken(2, 11, false)).toBe(10);
  });
});
