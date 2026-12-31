import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { bouncesOn } from "./bouncesOn";

type Flight = Extract<BallSegment, { kind: "flight" }>;

const GROUND = 0.0368;
const across = ([x, , z]: Vec3) => Math.hypot(x, z);
const comesDown = (to: Vec3, [x, y, z]: Vec3): Flight => ({
  t0: 1,
  t1: 1.1,
  kind: "flight",
  from: [to[0] - x / 10, to[1] - y / 10, to[2] - z / 10],
  to,
  accel: [0, 0, 0],
});
const flights = (ball: BallSegment[]) => ball.filter((s): s is Flight => s.kind === "flight");

/** Joined without a jump, never quicker than before, and still at the end. */
const isOneWay = (last: Flight, ball: BallSegment[]) => {
  const legs = flights(ball);
  let [was, speed] = [last, across(flightVelocity(last, last.t1))];
  for (const leg of legs) {
    expect(leg.t0).toBeCloseTo(was.t1, 6);
    leg.from.forEach((v, i) => expect(v).toBeCloseTo(was.to[i]!, 6));
    const now = across(flightVelocity(leg, leg.t0));
    expect(now).toBeLessThan(speed + 0.01);
    [was, speed] = [leg, across(flightVelocity(leg, leg.t1))];
  }
  expect(speed).toBeLessThan(0.1);
  expect(ball.at(-1)).toMatchObject({ kind: "dead", at: was.to });
};

describe("a foul after the engine's record of it", () => {
  it("hops lower each time and rolls until it lies still", () => {
    const last = comesDown([-40, GROUND, -30], [-10, -12, -6]);
    const ball = bouncesOn(last);
    isOneWay(last, ball);
    const up = flights(ball).map((leg) => flightVelocity(leg, leg.t0)[1]);
    expect(up[0]).toBeCloseTo(4.8, 1);
    expect(up[1]).toBeLessThan(up[0]!);
    expect(across(ball.at(-1)!.kind === "dead" ? flights(ball).at(-1)!.to : last.to)).toBeGreaterThan(52); // prettier-ignore
  });

  it("comes down first when the record ends in the air", () => {
    const last = comesDown([-23, 0.9, -10], [-6, 2, -2]);
    const ball = bouncesOn(last);
    isOneWay(last, ball);
    expect(flights(ball)[0]!.to[1]).toBeCloseTo(GROUND, 3);
  });

  it("comes back off the wall and stays on the field", () => {
    const last = comesDown([-40, GROUND, -20], [-24, -1, 0]);
    const ball = bouncesOn(last);
    isOneWay(last, ball);
    const legs = flights(ball);
    legs.forEach(({ to }) => expect(distanceToWall(to[0], to[2])).toBeGreaterThan(0));
    expect(legs.some((leg) => flightVelocity(leg, leg.t0)[0] > 1)).toBe(true);
  });

  it("loses 4.2 metres a second in every second that it rolls", () => {
    const ball = bouncesOn(comesDown([-20, GROUND, -20], [-4.2, 0, 0]));
    const rest = ball.at(-1)!;
    // Half of 4.2 squared over 4.2, less the last of it at which it counts as still.
    expect(rest).toMatchObject({ kind: "dead" });
    if (rest.kind === "dead") expect(rest.at[0]).toBeCloseTo(-22.1, 1);
    expect(rest.t0).toBeCloseTo(2.1, 1);
  });

  it("lies still at once when it hardly moves", () => {
    const at: Vec3 = [-40, GROUND, -20];
    expect(bouncesOn(comesDown(at, [0.01, 0, 0]))).toEqual([
      { t0: 1.1, t1: 61.1, kind: "dead", at },
    ]);
  });
});
