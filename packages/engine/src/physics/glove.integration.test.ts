import { flyInto } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, Weather } from "../contract";
import { diceFor } from "../random";
import { ballAt, thrownPath, TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { gloveContact, receiveFly, receiveThrow } from "./glove";
import { dot } from "./impact";
import { fenceDistance } from "./park";
import { closingOf, type Glove, GLOVES } from "./pocket";
let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});
const still = { x: 0, y: 0, z: 0 };
const fast = { ...still, z: 34 };
const receiver = {
  id: "first",
  spot: "1B",
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  speed: 7,
  arm: 32,
  busyUntil: 0,
  ran: 0,
  lunge: null,
} as const;
describe("receiving a throw with the game's Rapier sweep", () => {
  it("holds a central throw and leaves a ball outside the web untouched", () => {
    expect(gloveContact(physics, fast, still, 0, 0).kind).toBe("held");
    expect(gloveContact(physics, fast, still, 0.13, 0).kind).toBe("missed");
    expect(gloveContact(physics, fast, still, 0, 0.18).kind).toBe("missed");
  });
  it("changes the direction of glancing blows on either edge and the fingertips", () => {
    const graze = (across: number, high: number) => {
      const impact = gloveContact(physics, fast, still, across, high);
      if (impact.kind !== "deflected") throw Error("expected deflection");
      expect(dot(impact.exit, impact.exit)).toBeLessThan(dot(fast, fast));
      return impact.exit;
    };
    expect(graze(0.107, 0).x).toBeLessThan(0);
    expect(graze(-0.107, 0).x).toBeGreaterThan(0);
    expect(graze(0, 0.15).y).toBeLessThan(0);
    expect(graze(0, -0.15).y).toBeGreaterThan(0);
  });
  it("distinguishes an incoming rocket from a toss into the same part of the pocket", () => {
    expect(gloveContact(physics, { ...fast, z: 40 }, still, 0.08, 0).kind).toBe("deflected");
    expect(gloveContact(physics, { ...fast, z: 20 }, still, 0.08, 0).kind).toBe("held");
  });
  it("ties glove placement to the receiver, the hop and the pitch seed", () => {
    const apply = (height: number, drop: number) => {
      const path = thrownPath([0, -30], [0, 0], 30, 0, 0, { targetHeight: height });
      return Array.from({ length: 500 }, (_, seed) =>
        receiveThrow(physics, path, TICKS, receiver, 1, drop, diceFor(seed, 1)),
      ).filter((r) => r.kind !== "held");
    };
    const skilled = apply(-0.45, 0.007),
      struggling = apply(-0.45, 0.05);
    expect(struggling).toEqual(apply(-0.45, 0.05));
    expect(struggling.length).toBeGreaterThan(skilled.length);
    expect(struggling.length).toBeGreaterThan(apply(1.2, 0.05).length);
    expect(struggling.some((r) => r.kind === "deflected" && r.path.points.length > 2)).toBe(true);
  });
});

describe("in Rapier", () => {
  beforeAll(() => R.init());

  it.each(["fielder", "first", "catcher"] as const)(
    "takes the blow at the hand's relative speed on a clean %s catch",
    (kind) => {
      const give = (ball: number, hand: number) => {
        let travel: number | undefined;
        const real: BatPhysics = {
          ...physics,
          flyInto: (...args) => {
            const result = flyInto(R, ...args);
            // Measure relative to the moving hand when the glove closes.
            travel = result?.way.at(-1)?.pouch.position.z;
            return result;
          },
        };
        const met = gloveContact(real, { ...still, z: ball }, { ...still, z: hand }, 0, 0, {
          glove: GLOVES[kind],
        });
        expect(met.kind).toBe("held");
        expect(travel).toBeGreaterThan(0);
        return travel!;
      };
      const planted = give(34, 0);
      expect(give(34, -3)).toBeGreaterThan(planted);
      expect(give(34, 3)).toBeLessThan(planted);
      expect(give(37, 3)).toBeCloseTo(planted, 6);
      // The legacy broadcast uses 20 m/s as a cutoff. The contact must stay continuous there.
      expect(Math.abs(give(20.01, 0) - give(19.99, 0))).toBeLessThan(0.0001);
    },
  );

  it("doesn't hold a ball on its way out of a glove that it has turned", () => {
    let last: ReturnType<typeof flyInto> = null;
    const real: BatPhysics = { ...physics, flyInto: (...asked) => (last = flyInto(R, ...asked)) };
    const fingers = closingOf(2, 4);
    const { kind } = gloveContact(real, { ...still, z: 47 }, still, 0.06, 0.01, { fingers });
    // Still flying the way it came, but the opening no longer faces there.
    expect(last!.velocity.z).toBeGreaterThan(0);
    expect(last!.seen.z).toBeLessThan(0);
    expect(last!.position.z).toBeLessThan(-GLOVES.fielder.deep);
    expect(kind).toBe("deflected");
  });

  describe("a ball that it doesn't hold", () => {
    const real = (): BatPhysics => ({ ...physics, flyInto: (...asked) => flyInto(R, ...asked) });
    const path = thrownPath([0, -30], [0, 0], 34, 0, 0, { targetHeight: 1.2 });
    const drops = (weather?: Weather, by: FielderNow = receiver, on = path, ticks = 45.4) =>
      Array.from({ length: 60 }, (_, seed) =>
        receiveFly(
          real(),
          on,
          ticks,
          by,
          { running: true, careless: 2 },
          diceFor(seed, 1),
          weather,
        ),
      ).flatMap((out) => (out.kind === "deflected" ? [out] : []));

    it("is on its own from where and when it leaves the leather", () => {
      const all = drops();
      expect(all.length).toBeGreaterThan(5);
      for (const { path: loose, glove } of all) {
        const [first, last] = [glove![0]!, glove![glove!.length - 1]!];
        const at = ballAt(path, 45.4);
        expect(first.tick).toBe(45.4);
        expect(first.ball[0]).toBeCloseTo(at.x, 2);
        expect(first.ball[1]).toBeCloseTo(at.height, 2);
        expect(first.ball[2]).toBeCloseTo(at.z, 2);
        expect(loose.startTick).toBe(last.tick);
        expect(loose.points[0]!.slice(1)).toEqual(last.ball);
        expect(last.tick - first.tick).toBeLessThan(0.2 * TICKS);
        // The glove looks at where the ball comes from.
        const from = ballAt(path, 40);
        expect((from.z - at.z) * first.opens[2]).toBeGreaterThan(0);
        // Clear of palm and fingers, so nothing is in its way anymore.
        const off = [0, 1, 2].map((n) => last.ball[n]! - last.palm[n]!) as [number, number, number];
        const deep = off[0] * last.opens[0] + off[1] * last.opens[1] + off[2] * last.opens[2];
        const beside = Math.sqrt(Math.max(0, off[0] ** 2 + off[1] ** 2 + off[2] ** 2 - deep ** 2));
        expect(Math.abs(deep) > 0.1 || beside > 0.09).toBe(true);
      }
    });

    it("goes along with a hand on the run", () => {
      const palmMoves = (by: FielderNow) => {
        const { glove } = drops(undefined, by)[0]!;
        const [first, last] = [glove![0]!, glove![glove!.length - 1]!];
        return (last.palm[0] - first.palm[0]) / ((last.tick - first.tick) / TICKS);
      };
      expect(palmMoves({ ...receiver, vx: 6 })).toBeGreaterThan(palmMoves(receiver) + 3);
    });

    it("doesn't take the hand into the wall", () => {
      const wall = fenceDistance(0);
      const toWall = thrownPath([0, -wall + 30], [0, -wall + 0.15], 34, 0, 0, {
        targetHeight: 1.2,
      });
      const all = drops(undefined, { ...receiver, z: -wall + 0.6 }, toWall);
      expect(all.length).toBeGreaterThan(5);
      const seen = all.flatMap(({ glove }) => glove ?? []);
      expect(seen.length).toBeGreaterThan(all.length);
      for (const { palm } of seen) expect(palm[2]).toBeGreaterThan(-wall + 0.055);
    });

    it.each([15, 25, 34])("stays in front of the wall at %i m/s", (speed) => {
      const wall = fenceDistance(0);
      let dropped = 0;
      for (const front of [0.15, 0.5]) {
        const toWall = thrownPath([0, -wall + 30], [0, -wall + front], speed, 0, 0, {
          targetHeight: 1.2,
        });
        const all = drops(undefined, { ...receiver, z: -wall + 0.8 }, toWall, toWall.arrives);
        dropped += all.length;
        for (const { path: loose, glove } of all) {
          for (const { ball } of glove ?? []) expect(ball[2]).toBeGreaterThan(-wall + 0.03);
          for (const [, , , z] of loose.points) expect(z).toBeGreaterThan(-wall - 0.001);
        }
      }
      expect(dropped).toBeGreaterThan(0);
    });
  });

  it.each([3, 10, 20, 34, 47])("a better hand holds all that a poorer one does, at %i m/s", (z) => {
    const real: BatPhysics = { ...physics, flyInto: (...asked) => flyInto(R, ...asked) };
    const spots = [-0.12, -0.08, -0.04, 0, 0.04, 0.08, 0.12];
    const holds = (careless: number, glove: Glove) =>
      spots.flatMap((x) =>
        spots.map((y) => {
          const fingers = closingOf(careless, 1);
          const { kind } = gloveContact(real, { ...still, z }, still, x, y, { glove, fingers });
          return kind === "held";
        }),
      );
    for (const glove of Object.values(GLOVES)) {
      const [good, poor] = [holds(0.4, glove), holds(2, glove)];
      expect(poor.filter((held, i) => held && !good[i])).toEqual([]);
      expect(good.filter(Boolean).length).toBeGreaterThan(15);
    }
  });
});
