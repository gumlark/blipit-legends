import "fake-indexeddb/auto";

import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { describe, expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound } from "./battingRound";
import { bouncesOn } from "./bouncesOn";
import { LOFT } from "./words";

vi.setConfig({ testTimeout: 120_000 });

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

/** How fast it still rolls at the end. Each stretch only has its average speed, which is that of its middle. */
const endsAt = (ball: BallSegment[]) => {
  const [before, last] = flights(ball)
    .slice(-2)
    .map(({ from, to, t0, t1 }) => ({
      speed: Math.hypot(to[0] - from[0], to[2] - from[2]) / (t1 - t0),
      lasts: t1 - t0,
    }));
  const slows = (before!.speed - last!.speed) / ((before!.lasts + last!.lasts) / 2);
  return last!.speed - (slows * last!.lasts) / 2;
};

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

  it("lies still at once when it hardly moves", () => {
    const at: Vec3 = [-40, GROUND, -20];
    expect(bouncesOn(comesDown(at, [0.01, 0, 0]))).toEqual([
      { t0: 1.1, t1: 61.1, kind: "dead", at },
    ]);
  });
});

it("no foul in practice stops dead on the field or hangs in the air", async () => {
  const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
  const round = new BattingRound({
    game: () => game,
    choose: (n) => ({
      kind: game.kinds[n % game.kinds.length]!,
      target: { x: (((n * 7) % 5) - 2) * 0.08, y: (((n * 3) % 5) - 2) * 0.1 },
    }),
    slower: () => 1,
    onSettled: () => {},
  });
  const lofts = Object.values(LOFT);
  let fouls = 0;
  for (let n = 0; n < 60; n++) {
    const off = (((n * 5) % 9) - 4) * 0.008 - 0.05;
    while (round.canSwing || round.waiting) {
      if (round.time + 1 / 60 >= round.picture.plate + off)
        round.swing({ since: 0, loft: lofts[n % lofts.length]! });
      round.advance(1 / 60);
    }
    while (!round.isOver) round.advance(1 / 60);
    const { script, stop } = round.picture;
    const last = flights(script.ball).at(-1)!;
    const [x, y, z] = last.to;
    // In the seats somebody has it, and a net stops it.
    if (round.hitAt !== null && !stop && Math.abs(x) > -z && distanceToWall(x, z) > 0) {
      fouls++;
      expect(y, `hit ${n}`).toBeLessThan(0.1);
      expect(endsAt(script.ball), `hit ${n}`).toBeLessThan(0.5);
    }
    round.next();
  }
  expect(fouls).toBeGreaterThan(3);
});
