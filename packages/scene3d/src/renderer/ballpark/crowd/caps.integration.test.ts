import { describe, expect, it } from "vitest";

import { BODIES, CAPPED } from "./people";
import { bodyAt, type Point, readLibrary } from "./posing.testHelper";

/** The parts of a cap in `packages/scene3d/scripts/ballpark/fans/build.py`. */
const [CAP, BILL] = [7, 8];
const [crowd, neighbours] = await Promise.all([readLibrary(), readLibrary("neighbours")]);
const heads = [
  ...[...CAPPED].map((body) => ["crowd", crowd, body] as const),
  // Those in `neighbours.ts` whose hair fits under a cap.
  ...[14, 16].map((body) => ["neighbours", neighbours, body] as const),
];
const across = (points: Point[], axis: 0 | 1 | 2) => {
  const values = points.map((p) => p[axis]);
  return { from: Math.min(...values), to: Math.max(...values) };
};
const long = ({ from, to }: { from: number; to: number }) => to - from;

describe("a spectator's cap", () => {
  it.each(heads)("has a bill and sits down on the head (%s)", (_, library, body) => {
    library.bodies[body]!.levels.slice(0, 2).forEach((_, level) => {
      const { rest, part } = bodyAt(library, body, level);
      const of = (wanted: number) => rest.filter((_, i) => part[i] === wanted);
      const [cap, bill] = [of(CAP), of(BILL)];
      const wide = long(across(cap, 0));
      expect(long(across(bill, 0))).toBeGreaterThan(0.85 * wide);
      // It sticks out in front by a third of the cap's width or more.
      expect(across(bill, 2).to - across(cap, 2).to).toBeGreaterThan(wide / 3);
      // The back covers more of the head than the front does.
      const middle = cap.filter(([x]) => Math.abs(x) < 0.03);
      const lowest = (points: Point[]) => across(points, 1).from;
      const back = lowest(middle.filter(([, , z]) => z < 0));
      expect(back).toBeLessThan(lowest(middle.filter(([, , z]) => z > 0.03)) - 0.01);
    });
  });
  it("is worn by children too", () => expect(CAPPED.has(BODIES.boy)).toBe(true));
});
