import { expect, it } from "vitest";

import type { Ratings } from "../contract";
import type { Dice } from "../random";
import { planBat } from "./sweptSwing";

const batter: Ratings = {
  contact: 0,
  power: 0,
  velocity: 0,
  fielding: 0,
  speed: 0,
  stamina: 0,
  movement: 0,
  control: 0,
};

it("reaching past the zone costs barrel control without rewarding extra speed", () => {
  const cut = (x: number, heading: number, power = false) => {
    const dice: Dice = { chance: () => 0.5, normal: (key) => (key === "batHeading" ? heading : 0) };
    return planBat(
      { swing: true, at: 0.4, aim: { x, y: 0 } },
      { batter, side: "R", strategy: power ? "power" : "balanced", protect: false, strikes: 0 },
      dice,
    );
  };
  const spread = (x: number, power = false) => {
    const a = cut(x, 1, power).direction(0);
    const b = cut(x, -1, power).direction(0);
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  };
  expect(spread(1)).toBeCloseTo(spread(0), 8);
  expect(spread(1.5)).toBeGreaterThan(spread(1) * 1.25);
  expect(cut(1.5, 1).rate).toBe(cut(0, 1).rate);
  expect(spread(0, true)).toBeGreaterThan(spread(0) * 1.15);
  expect(cut(0, 1, true).rate).toBeGreaterThan(cut(0, 1).rate);
});
