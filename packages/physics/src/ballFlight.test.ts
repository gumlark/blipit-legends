import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import {
  type Ball,
  flyBall,
  GROUND,
  type Moment,
  type Mover,
  type Place,
  type Shape,
  type Thing,
  type Throw,
  wall,
} from "./index";

const GRAVITY = 9.81;
const falls = () => ({ x: 0, y: -GRAVITY, z: 0 });
const hardball: Ball = { radius: 0.0366, mass: 0.145, bounce: 1, grip: 1, pull: falls };
const hard = { bounce: 0.5, grip: 0.4 };
const open: Place = { surfaceAt: () => hard, roll: 0, things: [] };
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
    expect(last.touch).toEqual(GROUND);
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
    const fence = { id: "fence", kind: "wall" };
    const things = [wall(fence, { from: [20, 30], to: [20, -30], height: 3, surface: hard })];
    const yard: Place = { ...open, things };

    it("comes back, without going into it", () => {
      const moments = fly(hardball, at({ x: 45, y: 2, z: 0 }), yard, ({ seconds }) => seconds > 1);
      const hit = moments.find(({ touch }) => touch)!;
      expect(hit.touch).toEqual(fence);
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
        const across = wall(fence, {
          from: [-nx * 20 - ux * 30, -nz * 20 - uz * 30],
          to: [-nx * 20 + ux * 30, -nz * 20 + uz * 30],
          height: 3,
          surface: hard,
        });
        const far = ({ x, z }: Moment["position"]) => -(x * nx + z * nz);
        const moments = fly(
          hardball,
          at({ x: -nx * 40, y: 2, z: -nz * 40 }),
          { ...open, things: [across] },
          ({ seconds }) => seconds > 1,
        );
        const reach = Math.max(...moments.map(({ position }) => far(position)));
        expect(reach, `${ux}, ${uz}`).toBeGreaterThan(19);
        expect(reach, `${ux}, ${uz}`).toBeLessThan(20);
      }
    });
  });

  describe("at other shapes", () => {
    const post = (shape: Shape): Thing => ({
      id: "post",
      kind: "post",
      pose: { position: { x: 10, y: 1, z: 0 } },
      parts: [{ shape, surface: hard }],
    });
    const corners = [-0.2, 0.2].flatMap((x) =>
      [-0.5, 0.5].flatMap((y) => [-0.2, 0.2].map((z) => ({ x, y, z }))),
    );
    it.each<[string, Shape]>([
      ["a box", { kind: "box", half: { x: 0.2, y: 0.5, z: 0.2 } }],
      ["a ball", { kind: "ball", radius: 0.2 }],
      [
        "an upright capsule",
        { kind: "capsule", from: { x: 0, y: -1, z: 0 }, to: { x: 0, y: 1, z: 0 }, radius: 0.2 },
      ],
      [
        "a lying capsule",
        { kind: "capsule", from: { x: 0, y: 0, z: 1 }, to: { x: 0, y: 0, z: -1 }, radius: 0.2 },
      ],
      ["a hull", { kind: "hull", points: corners }],
    ])("comes back off %s", (_, shape) => {
      const straight = { ...hardball, pull: () => ({ x: 0, y: 0, z: 0 }) };
      const hit = fly(
        straight,
        at({ x: 40, y: 0, z: 0 }),
        { ...open, things: [post(shape)] },
        untilTouch,
      ).at(-1)!;
      expect(hit.touch).toEqual({ id: "post", kind: "post" });
      expect(hit.position.x).toBeLessThan(9.8);
      expect(hit.position.x).toBeGreaterThan(9.3);
      expect(hit.velocity.x).toBeCloseTo(-20, 0);
    });

    it("refuses a hull without a volume", () => {
      const flatHull = post({ kind: "hull", points: [{ x: 0, y: 0, z: 0 }] });
      expect(() =>
        fly(hardball, at({ x: 40, y: 2, z: 0 }), { ...open, things: [flatHull] }),
      ).toThrow("hull");
    });

    it("gets the speed of something that comes toward it", () => {
      const paddle: Mover = {
        id: "paddle",
        kind: "paddle",
        parts: [{ shape: { kind: "box", half: { x: 0.05, y: 0.5, z: 0.5 } }, surface: hard }],
        poseAt: (seconds) => ({
          position: { x: 10 - 10 * seconds, y: 1, z: 0 },
          turn: { x: 0, y: 0, z: 0, w: 1 },
        }),
      };
      const straight = { ...hardball, pull: () => ({ x: 0, y: 0, z: 0 }) };
      let hit: Moment | undefined;
      flyBall(
        R,
        straight,
        at({ x: 40, y: 0, z: 0 }),
        open,
        (moment) => {
          if (moment.touch) hit = structuredClone(moment);
          return moment.touch !== null;
        },
        [paddle],
      );
      expect(hit!.touch).toEqual({ id: "paddle", kind: "paddle" });
      expect(hit!.velocity.x).toBeCloseTo(-10 - 0.5 * 50, 0);
    });

    it("is never let through by something fast and thin, whenever they meet", () => {
      for (let i = 0; i < 40; i++) {
        const plate: Mover = {
          id: "plate",
          kind: "plate",
          parts: [{ shape: { kind: "box", half: { x: 0.03, y: 1, z: 1 } }, surface: hard }],
          poseAt: (seconds) => ({ position: { x: 10 + i / 50 - 20 * seconds, y: 1, z: 0 } }),
        };
        const touched: boolean[] = [];
        flyBall(
          R,
          hardball,
          at({ x: 45, y: 1, z: 0 }),
          open,
          ({ touch, seconds }) => {
            if (touch?.id === "plate") touched.push(true);
            return seconds > 0.25;
          },
          [plate],
        );
        expect(touched.length, `${i}`).toBeGreaterThan(0);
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

  it("names the thing that was struck, not one whose box is nearer", () => {
    // A long slanted beam: the ball strikes the small block in the empty corner of the beam's box.
    const beam: Thing = {
      id: "beam",
      kind: "beam",
      parts: [
        {
          shape: {
            kind: "hull",
            points: [
              { x: 5, y: 0, z: -4 },
              { x: 5.2, y: 0, z: -4 },
              { x: 9, y: 0, z: 4 },
              { x: 9.2, y: 0, z: 4 },
              { x: 5, y: 3, z: -4 },
              { x: 9, y: 3, z: 4 },
            ],
          },
          surface: hard,
        },
      ],
    };
    const block: Thing = {
      id: "block",
      kind: "block",
      parts: [
        {
          shape: { kind: "box", half: { x: 0.2, y: 2, z: 0.5 } },
          pose: { position: { x: 5.5, y: 1, z: 3 } },
          surface: hard,
        },
      ],
    };
    const thrown = at({ x: 30, y: 1, z: 0 }, { position: { x: 0, y: 1, z: 3 } });
    const last = fly(hardball, thrown, { ...open, things: [beam, block] }, untilTouch).at(-1)!;
    expect(last.touch).toEqual({ id: "block", kind: "block" });
  });

  it.each<[string, Shape]>([
    ["a low box", { kind: "box", half: { x: 0.23, y: 0.04, z: 3 } }],
    [
      "a shin",
      { kind: "capsule", from: { x: 0, y: 0.1, z: -3 }, to: { x: 0, y: 0.1, z: 3 }, radius: 0.06 },
    ],
  ])("names %s that a falling ball strikes close to the ground", (id, shape) => {
    const low: Thing = {
      id,
      kind: "low",
      parts: [
        {
          shape,
          pose: { position: { x: 0, y: shape.kind === "box" ? 0.04 : 0, z: 0 } },
          surface: hard,
        },
      ],
    };
    // Some meet the front of it, some the top, all while they still come down.
    for (const height of [0.23, 0.25, 0.27, 0.29]) {
      const thrown = at({ x: 20, y: -3, z: 0 }, { position: { x: -1, y: height, z: 0 } });
      const first = fly(hardball, thrown, { ...open, things: [low] }, untilTouch).at(-1)!;
      expect(first.position.x).toBeGreaterThan(-0.5);
      expect(first.touch).toEqual({ id, kind: "low" });
    }
  });

  it("names a low thing that a ball strikes fast and from high above", () => {
    const half = { x: 0.23, y: 0.032, z: 0.23 };
    const pose = { position: { x: 0, y: 0.032, z: 0 } };
    const base = {
      id: "base",
      kind: "base",
      parts: [{ shape: { kind: "box", half }, surface: hard }],
    };
    const place = { ...open, things: [{ ...base, pose } as Thing] };
    for (let height = 1; height < 1.4; height += 0.02) {
      const drop = at({ x: 3, y: -45, z: 0 }, { position: { x: -0.07, y: height, z: 0 } });
      expect(fly(hardball, drop, place, untilTouch).at(-1)!.touch).toEqual({
        id: "base",
        kind: "base",
      });
    }
  });

  it("doesn't name a wall near a ball that only skims the ground", () => {
    const line = { from: [0.4, 2], to: [0.4, -2], height: 2, surface: hard } as const;
    const things = [wall({ id: "fence", kind: "wall" }, line)];
    const skims = at({ x: 10, y: -0.6, z: 0 }, { position: { x: 0, y: 0.044, z: 0 } });
    const touches = fly(hardball, skims, { ...open, things }, ({ seconds }) => seconds > 0.06)
      .filter(({ touch }) => touch)
      .map(({ position, touch }) => ({ kind: touch!.kind, x: position.x }));
    expect(touches.map(({ kind }) => kind)).toEqual(["ground", "wall"]);
    expect(touches[0].x).toBeLessThan(0.2);
    expect(touches[1].x).toBeGreaterThan(0.3);
  });

  it.each([
    [0.5, "wall"],
    [0.2, "ground"],
  ])("forgets a thing after its time: %d s, then it meets the %s", (until, met) => {
    // The ball gets there after 0.3 seconds, and to the ground after 0.45.
    const ahead = wall(
      { id: "w", kind: "wall" },
      { from: [6, 2], to: [6, -2], height: 3, surface: hard },
    );
    const place = { ...open, things: [{ ...ahead, until }] };
    const last = fly(hardball, at({ x: 20, y: 0, z: 0 }), place, untilTouch).at(-1)!;
    expect(last.touch!.kind).toBe(met);
  });

  it("loses most of its speed and spin to padding", () => {
    const pad = (leaves?: number): Place => ({
      ...open,
      things: [
        wall(
          { id: "pad", kind: "gear" },
          { from: [6, 2], to: [6, -2], height: 3, surface: { bounce: 0.2, grip: 0.4, leaves } },
        ),
      ],
    });
    // Along the pad for the most part, which bounce and grip leave alone.
    const thrown = at({ x: 10, y: 4, z: 14 }, { position: { x: 5, y: 1, z: -1.5 } });
    const speed = (leaves?: number) => {
      const { velocity, touch } = fly(hardball, thrown, pad(leaves), untilTouch).at(-1)!;
      expect(touch!.id).toBe("pad");
      return Math.hypot(velocity.x, velocity.y, velocity.z);
    };
    expect(speed()).toBeGreaterThan(9);
    expect(speed(0.25)).toBeCloseTo(0.25 * Math.hypot(10, 4, 14), 0);
    // It only ever takes away.
    expect(speed(1)).toBeCloseTo(speed(), 5);
  });

  describe("over a hill", () => {
    const slope = 0.1;
    // A cone, half a metre high.
    const heightAt = (x: number, z: number) => Math.max(0, 0.5 - slope * Math.hypot(x - 10, z));
    const cone = { middle: { x: 10, y: 0, z: 0 }, radius: 5, heightAt };
    const place = { ...open, hills: [cone] };
    const off = ({ position: { x, y, z } }: Moment) => y - 0.0366 - heightAt(x, z);

    it.each([4, 12, 25])("goes up its side without a jump at %d m/s", (speed) => {
      const rolls = at({ x: speed, y: 0, z: 0 }, { position: { x: 3, y: 0.0366, z: 0 } });
      const up = fly(hardball, rolls, place, ({ position }) => position.x > 9.9);
      expect(up.at(-1)!.position.x).toBeGreaterThan(speed > 4 ? 9.9 : 9);
      for (const moment of up) {
        expect(off(moment)).toBeGreaterThan(-0.01);
        // The foot of this cone is a sharp bend, so a fast one hops there.
        expect(off(moment)).toBeLessThan((speed * slope) ** 2 / (2 * GRAVITY) + 0.02);
      }
    });

    it("bounces off its side as off tilted ground", () => {
      const drop = at({ x: 0, y: -10, z: 0 }, { position: { x: 7, y: 1, z: 0 } });
      const hop = fly(hardball, drop, place, untilTouch).at(-1)!;
      expect(hop.touch!.kind).toBe("ground");
      expect(hop.position.y).toBeCloseTo(0.0366 + 0.2, 1);
      // The side faces the thrower.
      expect(hop.velocity.x).toBeLessThan(-0.5);
      expect(hop.velocity.y).toBeGreaterThan(3);
    });

    it("changes nothing for a ball that stays away", () => {
      const away = at({ x: -20, y: 5, z: 0 });
      expect(fly(hardball, away, place)).toEqual(fly(hardball, away));
    });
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
