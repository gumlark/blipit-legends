import { BASKET, basketSpot } from "@blipit/scene3d/field/ballBasket";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { expect, it } from "vitest";

import { type BallBasket, FLIES, loadBasket } from "./ballBasket";

const [x, ground, z] = basketSpot("R");
const isIn = ({ at }: BallBasket["balls"][number]) =>
  Math.abs(at[0] - x) < BASKET.half && Math.abs(at[2] - z) < BASKET.half;
const run = (basket: BallBasket, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) basket.step(1 / 60);
};

it("holds a pile of balls that lie on each other and don't run into each other", async () => {
  const basket = await loadBasket("R");
  expect(basket.balls).toHaveLength(BASKET.holds);
  expect(basket.balls.every(isIn)).toBe(true);
  const heights = basket.balls.map(({ at }) => at[1] - ground);
  expect(Math.max(...heights)).toBeLessThan(BASKET.rim);
  expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.035);
  for (const [i, a] of basket.balls.entries())
    for (const b of basket.balls.slice(i + 1))
      expect(Math.hypot(...a.at.map((v, n) => v - b.at[n]!))).toBeGreaterThan(0.068);
  basket.dispose();
});

it("has one less with every ball taken, and lies still again soon", async () => {
  const basket = await loadBasket("L");
  basket.take();
  expect(basket.left).toBe(BASKET.holds - 1);
  expect(basket.balls).toHaveLength(BASKET.holds - 1);
  run(basket, 3);
  expect(basket.step(1 / 60)).toBe(false);
  basket.dispose();
});

const hand: Vec3 = [-3.5, 1.9, -1.2];
const handful = [0, 1, 2, 3].map((n) => ({
  at: [hand[0] + n * 0.08, hand[1], hand[2]] as Vec3,
  turn: [0, 0, 0, 1] as const,
}));

it("gets most of what is thrown to it", async () => {
  const basket = await loadBasket("R", 1);
  basket.take();
  expect(basket.left).toBe(0);
  for (let n = 0; n < 3; n++) {
    basket.toss(handful);
    run(basket, 1.8);
  }
  run(basket, FLIES);
  expect(basket.left).toBeGreaterThan(8);
  basket.dispose();
});

it("clears away balls that lie outside, and goes on", async () => {
  const basket = await loadBasket("R", 1);
  basket.toss(handful);
  run(basket, 0.5);
  expect(basket.balls).toHaveLength(5);
  basket.tidy();
  expect(basket.balls).toHaveLength(1);
  basket.toss(handful);
  run(basket, FLIES + 1);
  expect(basket.left).toBeGreaterThan(2);
  basket.dispose();
});
