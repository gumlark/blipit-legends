import { type Ball, flyBall, type Moment } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import type { Ballpark, ParkLayout } from "../contract";
import { battedPath, thrownPath } from "./ball";
import { roomAt, validPark, wallHeight } from "./park";
import { parkLine } from "./parkLine";
import { parkThings } from "./parkThings";
import { USUAL_LAYOUT } from "./usualPark";

/** An old park between streets: near and high in left, far in right, with little room beside third. */
const ODD: Ballpark = {
  fence: [[-45, 94.5, 11.3], [-20, 105, 11.3], [-19, 112, 2], [5, 128, 1.5], [30, 118, 1.5], [45, 92, 1]], // prettier-ignore
  layout: {
    sides: {
      left: [[93, 1.4], [70, 4], [40, 11], [22, 15], [0, 15]], // prettier-ignore
      right: [[88, 6], [60, 14], [30, 15], [0, 15]], // prettier-ignore
    },
    railHeight: 0.9,
    dugouts: { ...USUAL_LAYOUT.dugouts, up: 17, half: 7, ahead: 1.2 },
    poles: { top: 18, radius: 0.12, screen: { from: 11.5, to: 17.5, wide: 0.5 } },
    net: { top: 7, out: 0.12, thick: 0.06, beyond: 10 },
    pens: null,
    batterEye: { half: 9, out: 6, top: 9, hill: null },
    screen: null,
    stands: { ...USUAL_LAYOUT.stands, upper: null, porch: null, alleys: { from: 24, to: 38, right: USUAL_LAYOUT.stands.lower, left: null } }, // prettier-ignore
  },
};

const baseball: Ball = {
  radius: 0.0368,
  mass: 0.145,
  bounce: 1,
  grip: 1,
  pull: (v) => ({ x: 0, y: -9.81 - 0.005 * Math.abs(v.y) * v.y, z: 0 }),
};
const grass = { bounce: 0.4, grip: 0.4, pace: 0.378 };

const fly = (from: readonly [number, number, number], to: readonly [number, number, number]) => {
  const moments: Moment[] = [];
  const spot = ([x, y, z]: readonly [number, number, number]) => ({ x, y, z });
  flyBall(
    R,
    baseball,
    { position: spot(from), velocity: spot(to), spin: { x: 0, y: 0, z: 0 } },
    { surfaceAt: () => grass, roll: 4, things: parkThings(ODD) },
    (moment) => {
      moments.push(structuredClone(moment));
      return false;
    },
  );
  return moments;
};
/** The ids of what it touched, without the ground. */
const struck = (moments: readonly Moment[]) =>
  moments.flatMap(({ touch }) => (touch && touch.kind !== "ground" ? [touch.kind] : []));

beforeAll(() => R.init());

describe("a park that says itself what is built around it", () => {
  it("has its wall where the rules have it, on two sides that differ", () => {
    expect(validPark(ODD)).toBe(true);
    const line = parkLine(ODD);
    for (let u = 0; u < line.length; u += 0.37) {
      const spot = line.at(u, 0);
      const room = roomAt(spot, ODD);
      // The rules measure straight away from the plate, and at -20 degrees this wall runs that way too.
      expect(room, `${spot}`).toBeLessThan(0.1);
      // In front of a dugout the engine plans with its rail.
      expect(room, `${spot}`).toBeGreaterThan(-1.25);
    }
    const beside = (side: number) => roomAt([side * 40, -30], ODD);
    expect(beside(1) - beside(-1)).toBeGreaterThan(1);
    expect(wallHeight([0, 15], ODD)).toBe(0.9);
    expect(wallHeight([-67, -67.5], ODD)).toBeCloseTo(11.3);
  });

  it("builds what it says and leaves away what it doesn't have", () => {
    const things = parkThings(ODD);
    const ids = things.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const gone of ["pen", "hill", "board", "upper", "canopy", "porch", "alley left"])
      expect(ids.filter((id) => id.includes(gone))).toEqual([]);
    for (const there of ["pole right 1", "net behind the plate 1", "darkWall center 1", "seats alley right 1"]) // prettier-ignore
      expect(ids).toContain(there);
    for (const { id, pose, parts } of things)
      for (const { shape } of parts)
        if (shape.kind === "box") {
          expect(Math.min(shape.half.x, shape.half.y, shape.half.z), id).toBeGreaterThan(0);
          if (id.startsWith("net")) expect(pose!.position.y + shape.half.y).toBeCloseTo(7);
        }
  });

  it("lets no ball through its wall on any side", () => {
    const lost: string[] = [];
    for (let i = 0; i < 180; i++) {
      const spray = i * 2 - 180;
      const speed = 18 + ((i * 7) % 40);
      const a = (spray * Math.PI) / 180;
      const [x, z] = [Math.sin(a), -Math.cos(a)];
      const far = Math.abs(spray) < 44 ? 60 : 3;
      let over = false;
      for (const { position: p } of fly(
        [far * x, 0.6, far * z],
        [speed * x, 1 + (i % 5), speed * z],
      )) {
        // prettier-ignore
        const inside = roomAt([p.x, p.z], ODD) > -0.02;
        over ||= !inside && p.y > wallHeight([p.x, p.z], ODD) - 0.05;
        // A dugout is open in front.
        const byDugout = Math.abs(p.x) > 9 && Math.abs(p.x) < 30 && p.z > -9;
        if (inside || over || byDugout) continue;
        lost.push(`${spray} at ${speed}: ${p.x}, ${p.z}`);
        break;
      }
    }
    expect(lost).toEqual([]);
  });

  it("plays the high wall, the net and the pole of its own", () => {
    // Over a usual fence, and off this one.
    expect(struck(fly([-55, 8, -60], [-30, 3, -32]))[0]).toBe("wall");
    expect(struck(fly([0, 1, 0], [0, 8, 35]))[0]).toBe("net");
    // Over the net, which is lower than elsewhere.
    expect(struck(fly([0, 7.5, 8], [0, 3, 35]))[0]).toBe("seats");
    const pole = 92 * Math.SQRT1_2;
    expect(struck(fly([pole - 8, 9, -pole + 8], [30, 2, -30]))[0]).toBe("pole");
  });

  it("is as usual in all that it leaves out", () => {
    const low = parkThings({ layout: { railHeight: 0.8 } });
    expect(low.map(({ id }) => id)).toEqual(parkThings().map(({ id }) => id));
    expect(low).not.toEqual(parkThings());
    expect(parkThings({ layout: {} })).toEqual(parkThings());
  });

  it("keeps a near fence of its own when it says nothing of the sides", () => {
    const fence = [[-45, 94.5, 3], [0, 120, 3], [45, 92, 3]] as const; // prettier-ignore
    const park: Ballpark = { fence, layout: { railHeight: 0.8 } };
    expect(validPark(park)).toBe(true);
    expect(roomAt([60, -60], park)).toBeCloseTo(roomAt([60, -60], { fence }));
    expect(wallHeight([0, 18], park)).toBe(0.8);
    // Its side walls begin nearer too, and a dugout has to end before that.
    const dugouts = { ...USUAL_LAYOUT.dugouts, up: 87 };
    expect(validPark({ layout: { dugouts } })).toBe(true);
    expect(validPark({ fence, layout: { dugouts } })).toBe(false);
  });

  it("reaches out to a wide side wall that turns in at the pole", () => {
    const side = [[80, 5], [40, 15], [0, 18.5]] as const; // prettier-ignore
    const wide: Ballpark = { layout: { sides: { left: side, right: side } } };
    expect(validPark(wide)).toBe(true);
    const at = (up: number, out: number) =>
      roomAt([(up + out) * Math.SQRT1_2, (out - up) * Math.SQRT1_2], wide);
    expect(at(40, 14.9)).toBeCloseTo(0.1, 6);
    expect(at(60, 9.9)).toBeCloseTo(0.1, 6);
    expect(at(60, 10.1)).toBeLessThan(0);
    // No jump at the corner, and the short end piece still stands.
    expect(at(80.001, 4.9)).toBeCloseTo(at(79.999, 4.9), 1);
    expect(at(90, 4)).toBeLessThan(0);
  });

  it("stops the plain ball at its own side wall without a fence of its own", () => {
    const side = [[90, 4], [40, 8], [0, 8]] as const; // prettier-ignore
    const near: Ballpark = { layout: { sides: { left: side, right: side } } };
    const weather = { celsius: 21, wind: [0, 0] as const, park: near };
    const farthest = (points: readonly (readonly number[])[]) =>
      Math.max(...points.map(([, x, , z]) => Math.hypot(x!, z!)));
    const foul = battedPath({ speed: 30, angle: 0, spray: 100 }, 0, weather);
    expect(farthest(foul.points)).toBeLessThan(9);
    expect(farthest(battedPath({ speed: 30, angle: 0, spray: 100 }, 0).points)).toBeGreaterThan(12);
    const wild = (park?: Ballpark) =>
      farthest(thrownPath([0, 0], [6, 6], 30, 0, 0, { weather: { ...weather, park } }).points);
    expect(wild(near)).toBeLessThan(9);
    expect(wild()).toBeGreaterThan(12);
  });

  it("is turned down as a whole when a part of it can't be built", () => {
    const { sides, dugouts, net, stands, poles, materials, pens, batterEye } = USUAL_LAYOUT;
    const wrong: Record<string, unknown> = {
      nothing: null,
      "a part nobody knows": { moat: 3 },
      "a missing measure": { net: { top: 9 } },
      "no side walls": { sides: null },
      "one side only": { sides: { right: sides.right } },
      "a side that turns back": { sides: { ...sides, left: [[90, 5], [95, 8], [0, 18.5]] } }, // prettier-ignore
      "a side that begins past its pole": { sides: { ...sides, left: [[120, 5], [50, 8], [0, 18.5]] } }, // prettier-ignore
      "sides that don't meet": { sides: { ...sides, left: [[90, 5], [50, 8], [0, 12]] } }, // prettier-ignore
      "a dugout behind the plate": { dugouts: { ...dugouts, up: 5 } },
      "a net below zero": { net: { ...net, top: -9 } },
      "a net under the dugout's roof": { net: { ...net, top: 2 } },
      "too many rows": { stands: { ...stands, lower: { ...stands.lower, rows: 5000 } } },
      "half a row": { stands: { ...stands, lower: { ...stands.lower, rows: 2.5 } } },
      "a deck of no number": { stands: { ...stands, lower: { ...stands.lower, deck: NaN } } },
      "a screen above its pole": { poles: { ...poles, top: 10 } },
      "a hill of no stuff": { materials: { ...materials, hill: null } },
      "a wall that adds speed": { materials: { ...materials, steel: { restitution: 2, friction: 0 } } }, // prettier-ignore
      "a dark wall all the way around": { batterEye: { ...batterEye, half: 180 } },
      "a bullpen in foul ground": { pens: { ...pens, right: { from: 40, to: 60 } } },
    };
    for (const [what, layout] of Object.entries(wrong)) {
      const park = { layout: layout as Partial<ParkLayout> };
      expect(validPark(park), what).toBe(false);
      expect(parkThings(park), what).toEqual(parkThings());
    }
  });
});
