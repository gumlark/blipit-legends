import { expect, it } from "vitest";

import { goal } from "../../utils/drawPitch";
import type { Result } from "./Bullpen";
import { advice, drills, targetFor } from "./coach";
const middle = { x: 0, y: 0 };
const pitch: Result = {
  hit: false,
  kind: "slider",
  goal: goal(0),
  control: "keyboard",
  quality: 80,
  aim: middle,
  spot: { x: 0.9, y: 0 },
};
it("separates early and late timing at the same score from location and gesture mistakes", () => {
  expect(advice({ ...pitch, timing: -180 })).toMatch(/Early/);
  expect(advice({ ...pitch, timing: 180 })).toMatch(/Late/);
  expect(advice({ ...pitch, timing: 0 })).toMatch(/Good aim.*right/);
  expect(advice({ ...pitch, hit: true })).toBe("On target");
  expect(advice({ ...pitch, aim: { x: 0, y: 1 } })).toBe("Aim lower");
  expect(advice({ ...pitch, line: [middle], off: { x: -0.4, y: 0 } })).toMatch(/right/);
  expect(advice({ ...pitch, line: [middle], off: { x: 0, y: 0.3 } })).toMatch(/lower/);
});
it("keeps each five-pitch set inside the zone and mirrors away for lefties", () => {
  for (const drill of drills) {
    const points = Array.from({ length: 5 }, (_, turn) =>
      targetFor({ drill, hits: turn, turn, left: false }),
    );
    for (const p of points)
      expect(Math.max(Math.abs(p.x), Math.abs(p.y)) + p.radius).toBeLessThanOrEqual(1);
    if (drill === "Four corners") expect(new Set(points.map((p) => p.x + "," + p.y)).size).toBe(4);
    if (drill === "Low and away")
      expect(targetFor({ drill, hits: 0, turn: 0, left: true }).x).toEqual(-points[0]!.x);
    if (drill === "Climb the ladder") expect(points[4]!.y).toBeGreaterThan(points[0]!.y);
  }
});
