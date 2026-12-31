import { describe, expect, it } from "vitest";

import { planOf, type Point } from "./plan";

/** A way through these places, a few pixels at a time, as a finger reports it. */
const way = (...places: [number, number][]): Point[] =>
  places.slice(1).flatMap(([x, y], i) => {
    const [fromX, fromY] = places[i]!;
    return Array.from({ length: 11 }, (_, k) => ({
      x: fromX + ((x - fromX) * k) / 10,
      y: fromY + ((y - fromY) * k) / 10,
    }));
  });

const ring = (turns: number): Point[] =>
  Array.from({ length: 40 }, (_, i) => {
    const angle = (i / 39) * turns * 2 * Math.PI;
    return { x: 200 + 50 * Math.cos(angle), y: 200 + 50 * Math.sin(angle) };
  });

describe("a drawn plan", () => {
  it("is a bunt for a flat line, either way, a little off level too", () => {
    expect(planOf(way([50, 200], [180, 200]))).toBe("bunt");
    expect(planOf(way([180, 190], [50, 215]))).toBe("bunt");
  });

  it("is to protect for a V, and to swing for power for one upside down", () => {
    expect(planOf(way([100, 100], [140, 180], [180, 100]))).toBe("protect");
    expect(planOf(way([100, 180], [140, 100], [180, 180]))).toBe("power");
  });

  it("is a tap for a finger that only slips", () => {
    expect(planOf(way([100, 100], [105, 103]))).toBe("tap");
    expect(planOf([{ x: 1, y: 1 }])).toBe("tap");
  });

  it("is nothing for any other shape", () => {
    // Straight up, too short, a circle, an L, and a zigzag.
    expect(planOf(way([100, 200], [102, 80]))).toBeNull();
    expect(planOf(way([100, 200], [140, 200]))).toBeNull();
    expect(planOf(ring(0.95))).toBeNull();
    expect(planOf(way([100, 100], [100, 200], [190, 200]))).toBeNull();
    expect(planOf(way([50, 100], [100, 180], [150, 100], [200, 180]))).toBeNull();
  });
});
