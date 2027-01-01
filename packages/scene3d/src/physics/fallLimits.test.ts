import { describe, expect, it } from "vitest";

import { jointTravel, tiltStop } from "./fallLimits";

const degrees = Math.PI / 180;
const limit = 40 * degrees;
const half = 25 * degrees;
const diagonal = Math.sin(half) / Math.SQRT2;
const bend = [diagonal, 0, diagonal, Math.cos(half)] as const;

describe("waist motion from the impact pose", () => {
  it("resists simultaneous forward and side bends inside the individual stops", () => {
    const travel = jointTravel(bend);
    expect(travel[0]).toBeLessThan(limit);
    expect(travel[2]).toBeLessThan(limit);
    const atRest = tiltStop(bend, [0, 0, 0], limit);
    expect(atRest[0]).toBeLessThan(0);
    expect(atRest[2]).toBeCloseTo(atRest[0], 10);
    expect(Math.hypot(...atRest)).toBeCloseTo(1400 * 10 * degrees, 8);
    expect(tiltStop(bend, [1, 0, 1], limit)[0]).toBeLessThan(atRest[0]);
    expect(tiltStop(bend, [-1, 0, -1], limit)).toEqual(atRest);
  });

  it("allows twist and a single bend within the stop", () => {
    for (const rotation of [
      [0, Math.sin(half), 0, Math.cos(half)],
      [Math.sin(0.2), 0, 0, Math.cos(0.2)],
    ] as const)
      expect(tiltStop(rotation, [0, 1, 0], limit)).toEqual([0, 0, 0]);
  });

  it("uses the same short arc on either side of a quaternion sign change", () => {
    expect(jointTravel([0, 0, 0, -1])).toEqual([0, 0, 0]);
    const opposite = jointTravel([-diagonal, 0, -diagonal, -Math.cos(half)]);
    expect(opposite[0]).toBeCloseTo(jointTravel(bend)[0], 12);
    expect(Math.hypot(...opposite)).toBeCloseTo(2 * half, 12);
  });
});
