import { expect, it } from "vitest";

import { goal } from "../../utils/drawPitch";
import type { Result } from "./Bullpen";
import { advice, correction, drills, targetFor } from "./coach";
const middle = { x: 0, y: 0 };
const pitch: Result = {
  hit: false,
  kind: "slider",
  goal: goal(0),
  control: "keyboard",
  quality: 80,
  aim: middle,
  requested: middle,
  command: middle,
  spot: { x: 0.9, y: 0 },
};
it("separates early and late timing at the same score from location and gesture mistakes", () => {
  expect(correction({ ...pitch, timing: -180 })).toMatch(/Early/);
  expect(correction({ ...pitch, timing: 180 })).toMatch(/Late/);
  expect(advice({ ...pitch, timing: 0 })).toMatch(/right.*Movement/);
  expect(advice({ ...pitch, hit: true })).toBe("Target hit");
  expect(advice({ ...pitch, aim: { x: 0, y: 1 } })).toContain("Aim lower");
  expect(correction({ ...pitch, line: [middle], off: { x: -0.4, y: 0 } })).toMatch(/right/);
  expect(correction({ ...pitch, line: [middle], off: { x: 0, y: 0.3 } })).toMatch(/lower/);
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

it("separates accurate aim from command, timing and the final crossing", () => {
  const low = { x: -0.8, y: -1 };
  const goal = { x: -0.5, y: -0.5, radius: 0.4 };
  const draw = {
    ...pitch,
    quality: 99,
    goal,
    aim: goal,
    requested: { x: -0.51, y: -0.5 },
    command: low,
    spot: low,
  };
  expect(advice(draw)).toBe("Pitch finished low · Pitcher variation");
  expect(advice({ ...draw, quality: 100, requested: goal })).toContain("Pitcher variation");
  expect(advice({ ...draw, command: goal })).toContain("Movement at the plate");
  expect(advice({ ...draw, requested: low })).toContain("Shape shifted");
  expect(advice({ ...draw, requested: low, timing: -260 })).toContain("Timing shifted");
  expect(advice({ ...draw, spot: goal, hit: true, quality: 55 })).toBe("Target hit");
});
