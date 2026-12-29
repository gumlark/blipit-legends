import { BASKET, basketSpot } from "@blipit/scene3d/field/ballBasket";
import { expect, it } from "vitest";

import { type BallBasket, loadBasket, REFILL_SECONDS } from "./ballBasket";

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
  expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.04);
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

it("is full enough again after a refill, before the pitcher reaches in", async () => {
  const basket = await loadBasket("R", 1);
  basket.take();
  expect(basket.left).toBe(0);
  basket.refill();
  run(basket, REFILL_SECONDS);
  expect(basket.balls.filter(isIn).length).toBeGreaterThan(BASKET.holds * 0.7);
  basket.dispose();
});

it("clears away balls that are outside when it is filled again, and goes on", async () => {
  const basket = await loadBasket("R", 1);
  basket.take();
  basket.refill();
  run(basket, 1);
  expect(basket.balls.filter(({ at }) => at[2] > z + BASKET.half).length).toBeGreaterThan(3);
  basket.refill();
  run(basket, REFILL_SECONDS);
  expect(basket.left).toBeGreaterThan(BASKET.holds * 0.7);
  expect(basket.balls.length).toBeLessThanOrEqual(BASKET.holds);
  basket.dispose();
});
