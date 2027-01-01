import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { expect, it } from "vitest";

import { keys } from "./measuredMotion.testHelper";
import { legsThrough, partOf, recordedThrow } from "./recordedBall";

it("shows the spin on each side of a ground hop and a wall rebound", () => {
  const legs = legsThrough(keys);
  expect(legs.map((s) => s.continuation)).toEqual([undefined, true, false, true, false]);
  expect(legs[1].to[1]).toBe(BALL_RADIUS);
  expect(legs.map((s) => s.spin?.[0])).toEqual([180, 180, -120, -120, 90]);
  expect(flightPosition(legs[2], 0.25)[1]).toBeGreaterThan(BALL_RADIUS);
});
it("ends at the catch before impact and still shows a hop 0.5 milliseconds before a pickup", () => {
  const fly = legsThrough(partOf(keys, 0, 0.1995));
  const pickup = legsThrough(partOf(keys, 0, 0.2005));
  expect(fly.every((s) => s.to[1] > BALL_RADIUS)).toBe(true);
  expect(pickup.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(pickup.at(-1)!.spin?.[0]).toBe(-120);
});
it("preserves the drift and timing of a deflected throw between the hand and glove", () => {
  const thrown: BallPath = {
    startTick: 32,
    lands: 20,
    leaves: null,
    points: [
      [0, 0, 1, 0],
      [5, 0.8, 1.6, 3],
      [10, 1, 1, 6],
      [20, 2, 0, 12],
    ],
  };
  const flights = recordedThrow(thrown, 0.2, 1, 1.2, [0, 1.6, 0], [1, 1.4, 6]);
  expect(flights[0].from).toEqual([0, 1.6, 0]);
  expect(flights[0].to[0]).toBeCloseTo(0.8);
  expect(flights[1].t0).toBeCloseTo(1.1);
  expect(flights[1].to).toEqual([1, 1.4, 6]);
  expect(flights[1].continuation).toBe(true);
  const bounced = recordedThrow(thrown, 0.5, 1, 1.5, [0, 1.6, 0], [2, 1, 12]);
  expect(bounced.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(bounced.at(-1)!.continuation).toBe(false);
  const short = recordedThrow(thrown, 0.4005, 1, 1.4005, [0, 1.6, 0], [2, 0.1, 12]);
  expect(short.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(short.at(-1)!.t0).toBeCloseTo(1.4, 6);
});
