import { describe, expect, it } from "vitest";

import { diceFor } from "../random";
import type { BatPhysics, BatTouch } from "./batPhysics";
import { add, BAT, cross, dot, freeBat, RADIUS, STRUCK_BALL, SWEET } from "./impact";
import { planBat, sweptSwingAt } from "./sweptSwing";

const average = {
  contact: 0,
  power: 0,
  velocity: 0,
  fielding: 0,
  stamina: 0,
  movement: 0,
  control: 0,
  speed: 0,
};
const by = {
  batter: average,
  side: "R",
  strategy: "balanced",
  protect: false,
  strikes: 0,
} as const;
const cut = { swing: true, at: 0.4, aim: { x: 0, y: 0 } } as const;
const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: cut.aim, seen: cut.aim } as const;
const touch: BatTouch = {
  status: "hit",
  time: 0.02,
  point: { x: 0, y: 0.8, z: 0 },
  normal: { x: 0, y: 0, z: -1 },
  surfaceVelocity: { x: 0, y: 0, z: -30 },
};

describe("the bat that strikes the ball", () => {
  const { pivot, angularVelocity, direction } = planBat(cut, by, diceFor(2, 1));
  const bat = freeBat(pivot, direction(0), angularVelocity, SWEET);

  it("turns about the hands, with its balance point where the wood has it", () => {
    const { position, turn } = bat.pose;
    expect(Math.hypot(...Object.values(add(position, pivot, -1)))).toBeCloseTo(
      BAT.balance - BAT.pivot,
      6,
    );
    // The hands hold still for that moment.
    const hands = add(bat.velocity, cross(bat.spin, add(pivot, position, -1)));
    expect(Math.sqrt(dot(hands, hands))).toBeLessThan(1e-9);
    // Its own +y points at the barrel.
    const { x, y, z, w } = turn;
    const up = { x: 2 * (x * y - z * w), y: 1 - 2 * (x * x + z * z), z: 2 * (y * z + x * w) };
    expect(dot(up, direction(0))).toBeCloseTo(1, 9);
  });

  it("has the whole length of the wood, with the bounce of the spot that is struck", () => {
    const ends = bat.parts.flatMap(({ shape }) => {
      if (shape.kind !== "capsule") throw new Error(shape.kind);
      return [shape.from.y + BAT.balance, shape.to.y + BAT.balance + shape.radius];
    });
    expect(Math.min(...ends)).toBeLessThan(0.22);
    expect(Math.max(...ends)).toBeCloseTo(BAT.length, 9);
    const bounceAt = (spot: number) =>
      freeBat(pivot, direction(0), angularVelocity, spot).parts.map(
        ({ surface }) => surface.bounce,
      );
    const [best, tip, handle] = [SWEET, BAT.length, 0.4].map(bounceAt) as number[][];
    for (const bounces of [best!, tip!, handle!]) expect(new Set(bounces).size).toBe(1);
    expect(tip![0]).toBeLessThan(best![0]! / 2);
    expect(handle![0]).toBeLessThan(best![0]! / 2);
  });

  it("asks the port for the blow, with the ball where the sweep left it", () => {
    const asked: Parameters<NonNullable<BatPhysics["strike"]>>[] = [];
    const physics: BatPhysics = {
      sweepSphereCapsule: ({ capsule }) => (capsule.radius === 0.033 ? touch : { status: "miss" }),
      strike: (...meeting) => {
        asked.push(meeting);
        return { velocity: { x: 0, y: 15, z: -35 }, spin: { x: 200, y: 0, z: 0 } };
      },
    };
    const result = sweptSwingAt(flight, cut, by, diceFor(2, 1), physics);
    if (result.hit !== "ball") throw new Error(result.hit);
    expect(asked).toHaveLength(1);
    const [ball, met] = asked[0]!;
    expect(ball).toBe(STRUCK_BALL);
    expect(ball.radius).toBe(RADIUS);
    expect(result.launch).toMatchObject({ speed: 38.08, angle: 23.2, spray: 0, spin: [200, 0, 0] });
    expect(result.launch.origin![2]).toBeCloseTo(met.position.z, 3);
  });

  it("counts a touch without a push as a miss", () => {
    const physics: BatPhysics = { sweepSphereCapsule: () => touch, strike: () => null };
    expect(sweptSwingAt(flight, cut, by, diceFor(2, 1), physics)).toEqual({ hit: "miss" });
  });
});
