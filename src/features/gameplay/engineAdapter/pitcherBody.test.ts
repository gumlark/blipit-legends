import { pitcherBody, type PitcherPart } from "@blipit/engine";
import { type Ball, flyBall } from "@blipit/physics";
import RAPIER from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

/** A ball hit straight back at the pitcher, with the real Rapier. */

type Capsule = Extract<PitcherPart["parts"][number]["shape"], { kind: "capsule" }>;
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

const capsulesOf = ({ parts }: PitcherPart): Capsule[] =>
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
const hitAt = (body: readonly PitcherPart[], spot: Vector, speed: number) => {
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

describe.each(["R", "L"] as const)("a ball hit back at a pitcher who throws %s", (throws) => {
  const body = pitcherBody({ throws });

  it("bounces off whatever it is hit at, and never gets into him", () => {
    for (const part of body)
      for (const capsule of capsulesOf(part))
        for (const speed of [15, 30, 40, 52]) {
          const { struck, after, deepest } = hitAt(body, middleOf(capsule), speed);
          const what = `${part.id} at ${speed} m/s`;
          expect(struck, what).not.toBeNull();
          expect(after, what).toBeLessThan(speed * 0.8);
          expect(deepest, what).toBeLessThan(0.01);
        }
  });

  it("says which part it was", () => {
    for (const id of ["pitcher:trunk", "pitcher:shin:left", "pitcher:shin:right"])
      expect(
        hitAt(body, middleOf(capsulesOf(body.find((part) => part.id === id)!)[0]), 40).struck,
      ).toBe(id);
  });

  it("goes past him when it is hit past him", () => {
    const side = throws === "L" ? -1 : 1;
    for (const spot of [v(0.3 * side, 0.9, -16.7), v(-1.8 * side, 0.9, -16.7), v(0, 2.3, -16.7)])
      expect(hitAt(body, spot, 40).struck).toBeNull();
  });
});
