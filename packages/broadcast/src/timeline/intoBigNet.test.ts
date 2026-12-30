import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { bigNetBetween, netPushed } from "@blipit/scene3d/renderer/ballpark/bigNet";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { planFoul } from "./foulBall";
import { dropFromNet, pocketed, stoppedByNet, throughNet } from "./intoBigNet";

const straightBack = flight(0, 0.8, [0, 1, 0], [2, 6, 32]);
const placeOf = (ball: BallSegment[], t: number): Vec3 => {
  const s = ball.find((b) => b.t0 <= t && b.t1 >= t)!;
  if (s.kind === "flight") return flightPosition(s, t);
  if (s.kind !== "roll") throw new Error(`${s.kind} at ${t}`);
  const k = (t - s.t0) / (s.t1 - s.t0);
  return s.from.map((v, n) => v + (s.to[n] - v) * k) as unknown as Vec3;
};

describe("a ball in the net behind the plate", () => {
  it("meets it behind the plate and past the dugouts, not over it and not from the seats", () => {
    expect(bigNetBetween([0, 5, 10], [0, 5, 25])?.at[2]).toBeCloseTo(18.6, 1);
    expect(bigNetBetween([20, 6, 5], [40, 6, 10])).not.toBeNull();
    expect(bigNetBetween([0, 9.5, 10], [0, 9.5, 25])).toBeNull();
    expect(bigNetBetween([0, 0.5, 10], [0, 0.5, 25])).toBeNull();
    expect(bigNetBetween([0, 5, 25], [0, 5, 10])).toBeNull();
    expect(bigNetBetween([0, 5, -80], [0, 5, -140])).toBeNull();
  });

  it("goes with the net without a jump, and falls down in front of it", () => {
    const touch = throughNet(straightBack)!;
    const flown = [
      { ...straightBack, t1: touch.t, to: touch.at },
      ...dropFromNet(straightBack, touch),
    ];
    const seen = stoppedByNet(flown)!;
    expect(seen.t).toBeCloseTo(touch.t, 2);
    const ball = pocketed(flown, seen);
    let deepest = 0;
    let was = placeOf(ball, 0);
    const until = ball[ball.length - 1].t1;
    for (let t = 1 / 240; t < until; t += 1 / 240) {
      const is = placeOf(ball, t);
      // Never faster than it came.
      expect(Math.hypot(...is.map((v, n) => v - was[n]))).toBeLessThan(0.25);
      deepest = Math.max(deepest, is[2] - touch.at[2]);
      was = is;
    }
    expect(deepest).toBeGreaterThan(0.4);
    expect(was[1]).toBeCloseTo(BALL_RADIUS, 5);
    expect(was[2]).toBeLessThan(touch.at[2] - 0.5);
  });

  it("sees a stop that the engine wrote down before the ball was there", () => {
    const touch = throughNet(straightBack)!;
    const t = touch.t - 0.012;
    const before = flightPosition(straightBack, t);
    const after: Vec3 = [before[0], before[1], touch.at[2] - 0.15];
    const ball: BallSegment[] = [
      { ...straightBack, t1: t, to: before },
      flight(t, t + 0.02, before, after),
      flight(t + 0.02, t + 0.6, after, [before[0], BALL_RADIUS, 17]),
    ];
    expect(stoppedByNet(ball)!.t).toBeCloseTo(touch.t, 2);
  });

  it("starts out as fast as the ball and hangs still in the end", () => {
    for (const speed of [8, 20, 45]) {
      expect(netPushed(speed, 0.001) / 0.001 / speed).toBeCloseTo(1, 1);
      expect(netPushed(speed, 2)).toBe(0);
    }
  });

  it("stops low fouls beside the dugouts too, and lets high ones into the seats", () => {
    expect(planFoul({ speed: 40, angle: 12, spray: 95 }).net).toBeDefined();
    expect(planFoul({ speed: 34, angle: 50, spray: 150 }).net).toBeUndefined();
  });
});
