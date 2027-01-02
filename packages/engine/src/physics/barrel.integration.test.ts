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

it("keeps the player's chosen angle, reach, speed and scatter on power swings", () => {
  const manual = (x: number, heading: number, loft?: number) => {
    const dice: Dice = {
      chance: () => 0.5,
      normal: (key) => (key === "batHeading" ? heading : key === "batSpeed" ? 1 : 0),
    };
    return planBat(
      {
        swing: true,
        at: 0.4,
        aim: { x, y: 0 },
        ...(loft === undefined ? {} : { shape: { loft } }),
      },
      { batter, side: "R", strategy: "power", protect: false, strikes: 0, byHand: true },
      dice,
    );
  };
  const base = manual(0, 1);
  expect(base.pivot).toEqual(manual(0, 1, 0).pivot);
  expect(manual(0, 1, 3).pivot).not.toEqual(base.pivot);
  // Headings differ by twice the old power spread, even on a reach.
  for (const x of [0, 1.5]) {
    const a = manual(x, 1).direction(0);
    const b = manual(x, -1).direction(0);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeCloseTo(
      2 * Math.sin((9 * 1.1 * Math.PI) / 180),
      7,
    );
  }
  const other = planBat(
    { swing: true, at: 0.4, aim: { x: 0, y: 0 } },
    { batter, side: "R", strategy: "balanced", protect: false, strikes: 0, byHand: true },
    { chance: () => 0.5, normal: () => 0 },
  );
  expect(base.rate / other.rate).toBeCloseTo((72 * 0.44704 + 1.3 + 1.6 * 1.1) / (72 * 0.44704), 7);
});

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
