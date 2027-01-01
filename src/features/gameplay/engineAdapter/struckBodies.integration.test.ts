import { type BodyThing, catcherBody, pitcherBody } from "@blipit/engine";
import { type Ball, flyBall } from "@blipit/physics";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

/** A ball hit straight at the pitcher or nicked back at the catcher, with the real Rapier. */

type Capsule = Extract<BodyThing["parts"][number]["shape"], { kind: "capsule" }>;
type Vector = Capsule["from"];
/** Without any air, so that every change of speed comes from a blow. */
const BALL: Ball = {
  radius: 0.0368,
  mass: 0.145,
  bounce: 1,
  grip: 1,
  pull: () => ({ x: 0, y: -9.81, z: 0 }),
};
const v = (x: number, y: number, z: number): Vector => ({ x, y, z });
const speedOf = ({ x, y, z }: Vector) => Math.hypot(x, y, z);
/** Off the bat, from in front of the plate. */
const FROM = v(0, 0.8, -0.5);

/**
 * Rapier lets a ball sink in a little before it pushes back, more the faster it is. From 27 starting
 * points a centimetre apart that was 9.2 to 10.4 mm at 52 m/s, so a third of its radius is the limit.
 */
const SINKS_IN = 0.012;

const capsulesOf = ({ parts }: BodyThing): Capsule[] =>
  parts.map(({ shape }) => {
    if (shape.kind !== "capsule") throw new Error("expected capsules only");
    return shape;
  });
const middleOf = ({ from, to }: Capsule) =>
  v((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
const minus = (a: Vector, b: Vector) => v(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;
/** Metres that the ball is inside. */
const depthIn = ({ from, to, radius }: Capsule, ball: Vector): number => {
  const [long, there] = [minus(to, from), minus(ball, from)];
  const k = Math.min(1, Math.max(0, dot(there, long) / dot(long, long)));
  const out = v(there.x - k * long.x, there.y - k * long.y, there.z - k * long.z);
  return radius + BALL.radius - speedOf(out);
};

/**
 * What a ball hit at a spot strikes first, how fast it is once it is clear of him, and the farthest
 * it gets into him. It can touch an arm and the leg behind it at once, so the first blow isn't all.
 */
const hitAt = (body: readonly BodyThing[], spot: Vector, speed: number) => {
  const place = { surfaceAt: () => ({ bounce: 0.5, grip: 0.4 }), roll: 4, things: body };
  const way = minus(spot, FROM);
  const far = speedOf(way);
  const falls = (9.81 * far) / speed / 2;
  const velocity = v((way.x / far) * speed, (way.y / far) * speed + falls, (way.z / far) * speed);
  const capsules = body.flatMap(capsulesOf);
  let struck: string | null = null;
  let [after, deepest] = [0, 0];
  flyBall(RAPIER, BALL, { position: FROM, velocity, spin: v(0, 0, 0) }, place, (moment) => {
    deepest = Math.max(deepest, ...capsules.map((capsule) => depthIn(capsule, moment.position)));
    if (moment.touch) after = speedOf(moment.velocity);
    struck ??= moment.touch?.id ?? null;
    return moment.seconds > (far / speed) * 1.5;
  });
  return { struck: struck as string | null, after, deepest };
};

beforeAll(() => RAPIER.init());

const PEOPLE = [
  {
    name: "a right-handed pitcher",
    body: pitcherBody({ throws: "R" }),
    past: [v(0.3, 0.9, -16.7), v(-1.8, 0.9, -16.7), v(0, 2.3, -16.7)],
  },
  {
    name: "a left-handed pitcher",
    body: pitcherBody({ throws: "L" }),
    past: [v(-0.3, 0.9, -16.7), v(1.8, 0.9, -16.7), v(0, 2.3, -16.7)],
  },
  {
    name: "a catcher in his crouch",
    body: catcherBody(),
    past: [v(-0.8, 0.8, 1.8), v(0.8, 0.8, 1.8), v(0, 1.4, 1.8)],
  },
];

describe.each(PEOPLE)("a ball hit at $name", ({ body, past }) => {
  it("bounces off whatever it is hit at, and never gets into him", () => {
    for (const part of body)
      for (const capsule of capsulesOf(part))
        for (const speed of [15, 30, 40, 52]) {
          const { struck, after, deepest } = hitAt(body, middleOf(capsule), speed);
          const what = `${part.id} at ${speed} m/s`;
          expect(struck, what).not.toBeNull();
          expect(after, what).toBeLessThan(speed * 0.8);
          expect(deepest, what).toBeLessThan(SINKS_IN);
        }
  });

  it("says which part it was, also close to the ground", () => {
    for (const part of body.filter(({ id }) => /trunk|shin/.test(id))) {
      // The last one, since the catcher's left arm is in front of that half of his chest.
      const spot = middleOf(capsulesOf(part).at(-1)!);
      expect(hitAt(body, spot, 40).struck).toBe(part.id);
    }
    // Off a shoe it is on the shin in the same moment. What it must not say is the ground.
    for (const part of body.filter(({ id }) => id.includes("foot"))) {
      const { struck } = hitAt(body, middleOf(capsulesOf(part)[0]), 40);
      expect([part.id, part.id.replace("foot", "shin")]).toContain(struck);
    }
  });

  it("goes past him when it is hit past him", () => {
    for (const spot of past) expect(hitAt(body, spot, 40).struck).toBeNull();
  });
});
