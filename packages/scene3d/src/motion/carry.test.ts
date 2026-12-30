import { expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { carriedArm, type CarryKey } from "./carry";
import { length, scale, sub } from "./vec";

const keys: CarryKey[] = [
  { after: -0.12, arm: [-0.25, 0.1, -0.35], velocity: [1, 2, 4] },
  { after: 0, arm: [-0.3, 0.35, 0.35], velocity: [2, -3, 38] },
  { after: 0.14, arm: [0.3, -0.35, 0.2], velocity: [3, -6, -2] },
];
const speedAt = (after: number): Vec3 =>
  scale(sub(carriedArm(keys, after)!, carriedArm(keys, after - 1e-5)!), 1e5);

it("lets go of the ball exactly where and as fast as it leaves", () => {
  expect(length(sub(carriedArm(keys, 0)!, keys[1].arm))).toBeLessThan(1e-9);
  expect(length(sub(speedAt(0), keys[1].velocity))).toBeLessThan(0.1);
  // And goes on from there as fast.
  expect(length(sub(speedAt(2e-5), keys[1].velocity))).toBeLessThan(0.1);
});

it("starts and ends with what the arm does by itself, and says nothing outside of that", () => {
  expect(length(sub(carriedArm(keys, -0.12)!, keys[0].arm))).toBeLessThan(1e-9);
  expect(length(sub(speedAt(-0.12 + 2e-5), keys[0].velocity))).toBeLessThan(0.1);
  expect(length(sub(carriedArm(keys, 0.14 - 1e-9)!, keys[2].arm))).toBeLessThan(1e-6);
  expect(carriedArm(keys, -0.121)).toBeNull();
  expect(carriedArm(keys, 0.14)).toBeNull();
});

it("swings round the shoulder and never across it", () => {
  for (let after = -0.12; after < 0.14; after += 0.001)
    expect(length(carriedArm(keys, after)!)).toBeGreaterThan(0.239);
});
