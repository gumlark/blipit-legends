import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import { type Ball, flyBall, type Moment, type Place, type Throw } from "./index";

const GRAVITY = 9.81;
const falls = () => ({ x: 0, y: -GRAVITY, z: 0 });
const hardball: Ball = { radius: 0.0366, mass: 0.145, bounce: 1, grip: 1, pull: falls };
const hard = { bounce: 0.5, grip: 0.4 };
const open: Place = { surfaceAt: () => hard, roll: 0, walls: [], room: () => 1000 };
const at = (velocity: Throw["velocity"], more: Partial<Throw> = {}): Throw => ({
  position: { x: 0, y: 1, z: 0 },
  velocity,
  spin: { x: 0, y: 0, z: 0 },
  ...more,
});

const fly = (ball: Ball, thrown: Throw, place = open, until = (_: Moment) => false) => {
  const moments: Moment[] = [];
  flyBall(R, ball, thrown, place, (moment) => {
    // The numbers are read out right away, as the engine does.
    moments.push(structuredClone(moment));
    return until(moment);
  });
  return moments;
};
const untilTouch = ({ touch }: Moment) => touch !== null;

beforeAll(() => R.init());

describe("flyBall", () => {
  it("falls as the pull says", () => {
    const last = fly(hardball, at({ x: 10, y: 0, z: 0 }), open, untilTouch).at(-1)!;
    const seconds = Math.sqrt((2 * (1 - hardball.radius)) / GRAVITY);
    expect(last.touch).toBe("ground");
    expect(Math.abs(last.seconds - seconds)).toBeLessThan(0.025);
    expect(last.position.x).toBeCloseTo(10 * last.seconds, 1);
  });

  it("hands the pull the height of the ball's underside and its spin", () => {
    const seen: number[][] = [];
    const ball: Ball = {
      ...hardball,
      pull: (_, height, spin) => {
        seen.push([height, spin.y]);
        return falls();
      },
    };
    fly(ball, at({ x: 0, y: 0, z: 0 }, { spin: { x: 0, y: 30, z: 0 } }), open, () => true);
    expect(seen[0]![0]).toBeCloseTo(1 - hardball.radius, 5);
    expect(seen[0]![1]).toBeCloseTo(30, 4);
  });

  it("multiplies the bounce of the ball and the ground", () => {
    const reboundOf = (bounce: number) => {
      const drop = at({ x: 0, y: 0, z: 0 }, { position: { x: 0, y: 3, z: 0 } });
      return fly({ ...hardball, bounce }, drop, open, untilTouch).at(-1)!.velocity.y;
    };
    const arrives = Math.sqrt(2 * GRAVITY * (3 - hardball.radius));
    expect(reboundOf(1) / arrives).toBeCloseTo(0.5, 1);
    expect(reboundOf(0.5) / arrives).toBeCloseTo(0.25, 1);
  });

  it("slides until it grips, then rolls at five sevenths of the speed", () => {
    const start = at({ x: 10, y: 0, z: 0 }, { position: { x: 0, y: hardball.radius, z: 0 } });
    const last = fly(hardball, start, open, ({ seconds }) => seconds > 3).at(-1)!;
    expect(last.velocity.x / 10).toBeGreaterThan(0.67);
    expect(last.velocity.x / 10).toBeLessThan(0.76);
    expect(-last.spin.z * hardball.radius).toBeCloseTo(last.velocity.x, 0);
  });

  it("stops where the roll says and then ends by itself", () => {
    const start = at({ x: 7, y: 0, z: 0 }, { position: { x: 0, y: hardball.radius, z: 0 } });
    const slow = fly(hardball, start, { ...open, roll: 4 }).at(-1)!;
    const slower = fly(hardball, start, { ...open, roll: 8 }).at(-1)!;
    expect(Math.abs(slow.velocity.x)).toBeLessThan(0.1);
    expect(slow.position.x).toBeGreaterThan(slower.position.x);
  });

  it("loses more speed in a hop on ground that yields", () => {
    const hop = (pace?: number) =>
      fly(
        hardball,
        at({ x: 27, y: -15, z: 0 }),
        { ...open, surfaceAt: () => ({ ...hard, pace }) },
        untilTouch,
      ).at(-1)!.velocity.x;
    expect(hop(0.5)).toBeLessThan(hop(undefined) - 2);
  });

  it("leaves a hop the share of its speed that the pace says", () => {
    const speed = 31;
    const yielding: Place = { ...open, surfaceAt: () => ({ ...hard, pace: 0.6 }) };
    const velocity = { x: speed * (Math.sqrt(3) / 2), y: -speed / 2, z: 0 };
    // How deep a step takes the ball into the ground differs, and one hop with it by up to a tenth.
    const kept = Array.from({ length: 40 }, (_, i) => {
      const start = at(velocity, { position: { x: 0, y: 0.05 + i / 100, z: 0 } });
      const after = fly(hardball, start, yielding, untilTouch).at(-1)!.velocity;
      return Math.sqrt(after.x ** 2 + after.y ** 2) / speed;
    });
    const mean = kept.reduce((sum, one) => sum + one) / kept.length;
    expect(Math.abs(mean - 0.6)).toBeLessThan(0.04);
    for (const one of kept) expect(Math.abs(one - 0.6)).toBeLessThan(0.13);
  });

  it("takes the surface under the ball", () => {
    const ice = { bounce: 0, grip: 0 };
    const start = at({ x: 10, y: 0, z: 0 }, { position: { x: 0, y: hardball.radius, z: 0 } });
    const place = { ...open, surfaceAt: (x: number) => (x < 5 ? ice : hard) };
    const moments = fly(hardball, start, place, ({ seconds }) => seconds > 1);
    const before = moments.findLast(({ position }) => position.x < 4.8)!;
    expect(before.velocity.x).toBeCloseTo(10, 2);
    expect(moments.at(-1)!.velocity.x).toBeLessThan(9);
  });

  describe("at a wall", () => {
    // Going up the page at x = 20, the open side is on the left, where the ball comes from.
    const walls = [{ from: [20, 30], to: [20, -30], height: 3, surface: hard }] as const;
    const yard: Place = { ...open, walls, room: (x) => Math.abs(20 - x) };

    it("comes back, without going into it", () => {
      const moments = fly(hardball, at({ x: 45, y: 2, z: 0 }), yard, ({ seconds }) => seconds > 1);
      const hit = moments.find(({ touch }) => touch === "wall")!;
      expect(hit.position.x).toBeCloseTo(20 - hardball.radius, 0);
      expect(hit.velocity.x).toBeLessThan(-10);
      expect(Math.max(...moments.map(({ position }) => position.x))).toBeLessThan(20);
    });

    it("goes over it when it is high enough", () => {
      const moments = fly(
        hardball,
        at({ x: 30, y: 12, z: 0 }),
        yard,
        ({ position }) => position.x > 22,
      );
      expect(moments.at(-1)!.position.x).toBeGreaterThan(22);
      expect(moments.some(({ touch }) => touch)).toBe(false);
    });

    it("stands in any direction", () => {
      for (const [ux, uz] of [
        [0.6, 0.8],
        [-0.6, 0.8],
        [0.6, -0.8],
        [-1, 0],
      ] as const) {
        // A wall 20 m from the start, crossed at a right angle.
        const [nx, nz] = [uz, -ux];
        const wall = {
          from: [-nx * 20 - ux * 30, -nz * 20 - uz * 30],
          to: [-nx * 20 + ux * 30, -nz * 20 + uz * 30],
          height: 3,
          surface: hard,
        } as const;
        const far = ({ x, z }: Moment["position"]) => -(x * nx + z * nz);
        const room = (x: number, z: number) => Math.abs(20 - far({ x, y: 0, z }));
        const moments = fly(
          hardball,
          at({ x: -nx * 40, y: 2, z: -nz * 40 }),
          { ...open, walls: [wall], room },
          ({ seconds }) => seconds > 1,
        );
        const reach = Math.max(...moments.map(({ position }) => far(position)));
        expect(reach, `${ux}, ${uz}`).toBeGreaterThan(19);
        expect(reach, `${ux}, ${uz}`).toBeLessThan(20);
      }
    });
  });

  it("needs only another definition for another ball", () => {
    const kickball: Ball = { radius: 0.127, mass: 0.4, bounce: 1.4, grip: 1, pull: falls };
    const bowlingBall: Ball = { radius: 0.108, mass: 6, bounce: 0.1, grip: 0.3, pull: falls };
    const thrown = at({ x: 8, y: 3, z: 0 });
    const highest = (ball: Ball) => {
      const moments = fly(ball, thrown, open, ({ seconds }) => seconds > 2);
      const first = moments.findIndex(({ touch }) => touch);
      return Math.max(...moments.slice(first).map(({ position }) => position.y - ball.radius));
    };
    expect(highest(kickball)).toBeGreaterThan(0.5);
    expect(highest(bowlingBall)).toBeLessThan(0.05);
  });

  it("gives the same path again, whatever flew before", () => {
    const thrown = at({ x: 30, y: 8, z: -20 }, { spin: { x: 100, y: 20, z: 180 } });
    const first = fly(hardball, thrown);
    fly(hardball, at({ x: 5, y: 5, z: 5 }));
    expect(fly(hardball, thrown)).toEqual(first);
  });

  it("frees its world when whoever watches fails", () => {
    const stop = new Error("stop");
    expect(() =>
      flyBall(R, hardball, at({ x: 1, y: 0, z: 0 }), open, () => {
        throw stop;
      }),
    ).toThrow(stop);
    expect(fly(hardball, at({ x: 1, y: 0, z: 0 }), open, untilTouch).length).toBeGreaterThan(5);
  });
});
