import { describe, expect, it } from "vitest";

import type { GroundSpot } from "../contract";
import { BAG_AT, distance, LEG, onPath } from "./field";
import { CLEAR, coverSpot, giveWay, type OnTheRun } from "./giveWay";

const walker = (x: number, z: number) => ({ x, z, vx: 0, vz: 0, speed: 8 });
/** Down a straight path along x, at 8 m/s. */
const runner: OnTheRun = { at: [0, 0], velocity: [8, 0] };

describe("covering a base", () => {
  it.each([1, 2, 3, 4] as const)("leaves the way to and from base %i free", (bag) => {
    const at = coverSpot(bag);
    for (let along = (bag - 1) * LEG; along <= Math.min(bag + 1, 4) * LEG; along += 0.1)
      expect(distance(at, onPath(along))).toBeGreaterThan(CLEAR);
    expect(distance(at, BAG_AT[bag])).toBeLessThan(1);
  });

  it("stays on his own side of second", () => {
    const [x, z] = BAG_AT[2];
    expect(coverSpot(2, [x, z - 3])[1]).toBeLessThan(z);
    expect(coverSpot(2, [x, z + 3])[1]).toBeGreaterThan(z);
  });
});

describe("a fielder in a runner's way", () => {
  it("steps off the path by the nearer side", () => {
    const to = giveWay(walker(4, 0.2), null, [runner])!;
    expect(to[1]).toBeGreaterThan(CLEAR);
  });

  it("stays on the outer side of a base until the runner is by", () => {
    const [x, z] = BAG_AT[3];
    const way = Math.SQRT1_2 * 8;
    // Coming from second, 4 m before third.
    const comes: OnTheRun = { at: [x + 2.83, z - 2.83], velocity: [-way, way] };
    const outside = walker(x + 0.1, z - 1.2);
    const past = (spot: GroundSpot) => (spot[0] + spot[1] - x - z) * Math.SQRT1_2;
    expect(past([outside.x, outside.z])).toBeLessThan(-CLEAR);
    expect(past(giveWay(outside, coverSpot(3), [comes])!)).toBeLessThan(-CLEAR);
  });

  it("lets somebody by who comes the other way, on his own side", () => {
    const back: OnTheRun = { at: [9, 0], velocity: [-7, 0] };
    const to = giveWay({ ...walker(0, 1.2), vx: 4 }, [13, -1.2], [back])!;
    expect(to[1]).toBeGreaterThanOrEqual(CLEAR);
  });

  it("waits at the edge when the runner would reach him", () => {
    const to = giveWay(walker(4, 2), [4, -5], [runner])!;
    expect(to[1]).toBeGreaterThanOrEqual(CLEAR);
    expect(to[1]).toBeLessThan(1);
  });

  it("crosses when he is over it well in time, or when the runner is by", () => {
    const goal: GroundSpot = [9, -3];
    expect(giveWay(walker(9, 0.7), goal, [runner])).toEqual(goal);
    expect(giveWay(walker(-1, 2), [-1, -5], [runner])).toEqual([-1, -5]);
  });

  it("walks around somebody who stands still", () => {
    const stands: OnTheRun = { at: [0, 0], velocity: [0, 0] };
    const f = walker(-2, 0.05);
    for (let i = 0; i < 400; i++) {
      const to = giveWay(f, [2, 0], [stands])!;
      const far = distance(to, [f.x, f.z]);
      const step = Math.min(0.05, far) / Math.max(far, 1e-9);
      f.x += (to[0] - f.x) * step;
      f.z += (to[1] - f.z) * step;
      expect(distance([f.x, f.z], [0, 0])).toBeGreaterThan(CLEAR - 0.02);
    }
    expect(distance([f.x, f.z], [2, 0])).toBeLessThan(0.1);
  });
});
