import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { flyInto, type Part, type Pouch, type Vector } from "./index";
import { gapTo } from "./shapes";

beforeAll(() => R.init());

const still = { x: 0, y: 0, z: 0 };
const ball = { radius: 0.0366, mass: 0.145, bounce: 1, grip: 1 };
const surface = { bounce: 0.05, grip: 0.7 };
/** A square bucket, 20 cm wide and 10 cm deep. */
const side = (x: number, y: number): Part => ({
  shape: { kind: "box", half: { x: x ? 0.01 : 0.12, y: y ? 0.01 : 0.12, z: 0.05 } },
  pose: { position: { x: 0.11 * x, y: 0.11 * y, z: -0.05 } },
  surface,
});
const bucket = (more: Partial<Pouch["sheet"]> = {}): Pouch => ({
  walls: [side(1, 0), side(-1, 0), side(0, 1), side(0, -1)],
  bottom: {
    shape: { kind: "box", half: { x: 0.12, y: 0.12, z: 0.01 } },
    pose: { position: { x: 0, y: 0, z: 0.01 } },
    surface,
  },
  mass: 1.6,
  inertia: 0.012,
  braked: 15,
  sheet: { mass: 0.12, push: 400, brake: 18, give: 0.06, ...more },
});
const thrown = (x: number, speed: number, spin: Vector = still) => ({
  position: { x, y: 0, z: -0.16 },
  velocity: { x: 0, y: 0, z: speed },
  spin,
});
const inside = ({ x, y, z }: Vector) => z > -0.1 && Math.max(Math.abs(x), Math.abs(y)) < 0.1;

describe("a ball that flies into something soft", () => {
  it("lies in it a moment later, slow or fast", () => {
    for (const speed of [8, 20, 34, 45]) {
      const { position } = flyInto(R, ball, thrown(0.02, speed), bucket(), 0.03)!;
      expect(inside(position), `${speed} m/s`).toBe(true);
      expect(position.z).toBeLessThan(0.06);
    }
  });

  it("pushes the hand back as hard as it came", () => {
    // Nobody holds the bucket: what the ball loses, the bucket gets.
    const loose = { ...bucket(), braked: 0 };
    const { velocity } = flyInto(R, ball, thrown(0, 30), loose, 0.2)!;
    const together = (0.145 * 30) / (0.145 + 1.6 + 0.12);
    expect(velocity.z).toBeGreaterThan(together - 1);
    expect(velocity.z).toBeLessThan(together + 1);
  });

  it("comes out again if nothing in it gives", () => {
    const stiff = flyInto(R, ball, thrown(0, 34), bucket({ push: 4e6, brake: 0 }), 0.03)!;
    const soft = flyInto(R, ball, thrown(0, 34), bucket(), 0.03)!;
    expect(stiff.position.z).toBeLessThan(soft.position.z);
  });

  it("glances off the edge to the side it struck", () => {
    for (const way of [1, -1]) {
      const { position, velocity } = flyInto(R, ball, thrown(way * 0.135, 30), bucket(), 0.03)!;
      expect(inside(position)).toBe(false);
      expect(way * velocity.x).toBeGreaterThan(1);
    }
  });

  it("is seen from the bucket as it turns", () => {
    const at = (after: number) => flyInto(R, ball, thrown(0.05, 40), bucket(), after)!;
    const { position, seen } = at(0.03);
    const next = at(0.0301);
    for (const axis of ["x", "y", "z"] as const)
      expect((next.position[axis] - position[axis]) / 0.0001, axis).toBeCloseTo(seen[axis], 0);
  });

  it("tells its whole way, with the bucket that it pushes along", () => {
    const { way, position, seen: _ } = flyInto(R, ball, thrown(0.135, 30), bucket(), 0.03)!;
    const [first, last] = [way[0]!, way[way.length - 1]!];
    expect(first.seconds).toBe(0);
    expect(first.ball.z).toBeCloseTo(-0.16, 6);
    expect(first.pouch.position).toEqual(still);
    way.slice(1).forEach(({ seconds, ball: at }, i) => {
      const before = way[i]!;
      expect(seconds).toBeGreaterThan(before.seconds);
      const far = Math.hypot(at.x - before.ball.x, at.y - before.ball.y, at.z - before.ball.z);
      expect(far).toBeLessThan(31 * (seconds - before.seconds));
    });
    // It ends where the ball is in the end, seen from the bucket there.
    const { position: middle, turn } = last.pouch;
    expect(middle.z).toBeGreaterThan(0);
    expect(Math.hypot(turn.x, turn.y, turn.z)).toBeGreaterThan(0.01);
    const off = ["x", "y", "z"].map((n) => last.ball[n as "x"] - middle[n as "x"]);
    expect(Math.hypot(...off)).toBeCloseTo(Math.hypot(position.x, position.y, position.z), 6);
  });

  it("never goes through a side on its way", () => {
    const deepest = (x: number, speed: number) => {
      const { way } = flyInto(R, ball, thrown(x, speed), bucket(), 0.05)!;
      let into = 0;
      for (const { ball: at, pouch } of way)
        for (const wall of bucket().walls)
          into = Math.max(into, ball.radius - gapTo(wall, pouch, at));
      return into;
    };
    for (const speed of [4, 15, 30, 45])
      for (const x of [0, 0.05, 0.08, 0.1, 0.12, 0.135])
        expect(deepest(x, speed), `${x} m aside, ${speed} m/s`).toBeLessThan(0.004);
  });

  it("isn't touched when it flies past", () => {
    expect(flyInto(R, ball, thrown(0.17, 30), bucket(), 0.03)).toBeNull();
  });

  it("notices the gentlest touch, and gives up on a ball that doesn't move", () => {
    for (const speed of [0.3, 0.5, 2]) {
      const slow = flyInto(
        R,
        ball,
        { ...thrown(0, speed), position: { ...still, z: -0.05 } },
        bucket(),
        0.03,
      );
      expect(inside(slow!.position), `${speed} m/s`).toBe(true);
      // Just arrived at the bottom, and not left there until it has drifted away.
      expect(Math.abs(slow!.velocity.z)).toBeLessThanOrEqual(speed);
    }
    expect(flyInto(R, ball, thrown(0, 0), bucket(), 0.03)).toBeNull();
    expect(flyInto(R, ball, thrown(0, NaN), bucket(), 0.03)).toBeNull();
  });

  it("does the same every time", () => {
    const go = () => flyInto(R, ball, thrown(0.07, 34, { x: 90, y: 5, z: 0 }), bucket(), 0.03);
    expect(go()).toEqual(go());
  });
});
