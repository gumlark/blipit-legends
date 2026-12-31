import { BASKET, basketSpot } from "@blipit/scene3d/field/ballBasket";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { BUCKET, bucketOf } from "@blipit/scene3d/timeline/bucket";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { type BallBasket, loadBasket } from "./ballBasket";
import { POURS } from "./bucketCoach";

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

/** Beside the basket he waits a second, pours, and stands with the empty bucket. */
const pouringCoach = (arm: "L" | "R", height: number): ActorTrack => {
  const side = arm === "R" ? -1 : 1;
  const [bx, , bz] = basketSpot(arm);
  const params = { side: "R", height } as const;
  const { duration } = getMotionInfo("bucket_pour", params);
  return {
    role: "coach_third",
    team: 0,
    playerId: null,
    physique: { height, heavy: 0, lean: 0, power: 0 },
    throws: "R",
    path: [{ t: 0, at: [bx + side * POURS, bz], yaw: (-side * Math.PI) / 2 }],
    segments: [
      { t0: 0, t1: 1, motion: "bucket_hold", offset: 0, params },
      { t0: 1, t1: 1 + duration, motion: "bucket_pour", offset: 0, params },
      { t0: 1 + duration, t1: 99, motion: "bucket_hold", offset: 0, params },
    ],
    reaches: [],
    equipment: { glove: "none", head: "cap", tool: "bucket" },
    visible: [0, 99],
  };
};
const FPS = 30;
const lowest = ({ balls }: BallBasket) => Math.min(...balls.map(({ at }) => at[1]));

it.each([
  ["R", 0.95],
  ["L", 1],
  ["R", 1.05],
] as const)(
  "is filled out of a bucket that tips, for a %s arm by a coach %d tall",
  async (arm, height) => {
    const basket = await loadBasket(arm, 0);
    const coach = pouringCoach(arm, height);
    const { touch } = getMotionInfo("bucket_pour").markers;
    basket.carry(bucketOf(coach, 0));
    expect(basket.balls).toHaveLength(BASKET.holds);
    let was = basket.balls;
    for (let t = 0; t < 1 + touch! + 0.45; t += 1 / FPS) {
      const bucket = bucketOf(coach, t);
      basket.carry(bucket);
      basket.step(1 / FPS);
      // Nothing falls out on the way up, and nothing goes through the bottom.
      if (t < 2.1) expect(lowest(basket), t.toFixed(2)).toBeGreaterThan(bucket.at[1] - BUCKET.deep - 0.02); // prettier-ignore
      // Every ball gets where it is by moving there: none appears, and none jumps.
      for (const [i, { at }] of basket.balls.entries())
        expect(Math.hypot(...at.map((v, n) => v - was[i]!.at[n]!)) * FPS).toBeLessThan(7);
      was = basket.balls;
    }
    expect(basket.balls).toHaveLength(BASKET.holds);
    expect(basket.left).toBeGreaterThanOrEqual(15);
    basket.dispose();
  },
);

it("goes on without the bucket, and clears away balls that lie outside", async () => {
  const basket = await loadBasket("R", 1);
  const coach = pouringCoach("R", 1);
  basket.carry(bucketOf(coach, 0));
  expect(basket.hasBucket).toBe(true);
  basket.tidy();
  expect(basket.balls).toHaveLength(1 + BASKET.holds);
  basket.carry(null);
  expect(basket.hasBucket).toBe(false);
  expect(basket.balls).toHaveLength(1);
  basket.dispose();
});
