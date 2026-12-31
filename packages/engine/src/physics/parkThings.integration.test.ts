import { type Ball, flyBall, type Moment, type Place, type Thing } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, describe, expect, it } from "vitest";

import type { Ballpark } from "../contract";
import { roomAt, wallHeight } from "./park";
import { parkLine } from "./parkLine";
import { parkThings } from "./parkThings";

const baseball: Ball = {
  radius: 0.0368,
  mass: 0.145,
  bounce: 1,
  grip: 1,
  // Drag as in the thick of a hit, enough for paths like those of a game.
  pull: (v) => {
    const drag = 0.0055 * Math.hypot(v.x, v.y, v.z);
    return { x: -drag * v.x, y: -9.81 - drag * v.y, z: -drag * v.z };
  },
};
const grass = { bounce: 0.4, grip: 0.4, pace: 0.378 };
const yard = (things = parkThings()): Place => ({ surfaceAt: () => grass, roll: 4, things });

/** Degrees from center field, degrees up and m/s, from above the plate or from `from`. */
const hit = (
  { spray, angle, speed, from = [0, 1, 0] }: { spray: number; angle: number; speed: number; from?: [number, number, number] }, // prettier-ignore
  things?: readonly Thing[],
): Moment[] => {
  const [a, e] = [spray, angle].map((d) => (d * Math.PI) / 180) as [number, number];
  const along = speed * Math.cos(e);
  const moments: Moment[] = [];
  flyBall(
    R,
    baseball,
    {
      position: { x: from[0], y: from[1], z: from[2] },
      velocity: { x: along * Math.sin(a), y: speed * Math.sin(e), z: -along * Math.cos(a) },
      spin: { x: 0, y: 0, z: 0 },
    },
    yard(things),
    (moment) => {
      moments.push(structuredClone(moment));
      return false;
    },
  );
  return moments;
};
const struck = (moments: readonly Moment[]) =>
  moments.flatMap(({ touch }) => (touch && touch.kind !== "ground" ? [touch.kind] : []));
const last = (moments: readonly Moment[]) => moments.at(-1)!.position;

beforeAll(() => R.init());

describe("the park's line", () => {
  it("is the engine's wall, all the way around", () => {
    for (const park of [
      undefined,
      { fence: [[-45, 94, 4], [0, 118, 3], [45, 107, 2]] } satisfies Ballpark, // prettier-ignore
    ]) {
      const line = parkLine(park);
      for (let u = 0; u < line.length; u += 0.37) {
        const spot = line.at(u, 0);
        const ahead = roomAt(spot, park);
        // In front of a dugout the engine plans with its rail.
        expect(ahead, `${spot}`).toBeLessThan(0.03);
        expect(ahead, `${spot}`).toBeGreaterThan(-1.75);
        if (Math.hypot(...spot) > 40 || Math.abs(spot[0]) < 11)
          expect(ahead, `${spot}`).toBeGreaterThan(-0.03);
      }
    }
  });
});

describe("what a ball in the park can strike", () => {
  it("has a name of its own for every thing", () => {
    const ids = parkThings().map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    // Every shape costs time in every step of every ball.
    expect(ids.length).toBeLessThan(300);
  });

  it("stays as low as a park's own fence, with nothing above it", () => {
    const heights = (fence: number) => {
      const park: Ballpark = { fence: [[-45, 100, fence], [45, 100, fence]] }; // prettier-ignore
      return parkThings(park).flatMap(({ id, pose, parts }) =>
        parts.flatMap(({ shape }) => {
          if (shape.kind !== "box") return [];
          expect(Math.min(shape.half.x, shape.half.y, shape.half.z), id).toBeGreaterThan(0);
          return / pen /.test(id) ? [{ id, top: pose!.position.y + shape.half.y }] : [];
        }),
      );
    };
    // The padding in front of a bullpen is 1.25 m high, and chain link stands on it.
    const low = heights(1);
    expect(low.length).toBeGreaterThan(1);
    expect(low.some(({ id }) => id.includes("chain link"))).toBe(false);
    for (const { id, top } of low) expect(top, id).toBeCloseTo(1);
    const high = heights(3).filter(({ id }) => id.includes("chain link"));
    expect(high.length).toBeGreaterThan(1);
    for (const { id, top } of high) expect(top, id).toBeCloseTo(3);
  });

  it("lets no ball through or under the wall, at any speed and on any side", () => {
    const lost: string[] = [];
    for (let i = 0; i < 360; i++) {
      const [spray, speed, angle] = [i - 180, 18 + ((i * 7) % 48), ((i * 5) % 13) - 2];
      const far = Math.abs(spray) < 50 ? 70 : 4;
      const a = (spray * Math.PI) / 180;
      const from: [number, number, number] = [far * Math.sin(a), 0.6, -far * Math.cos(a)];
      const moments = hit({ spray, angle, speed, from });
      let over = false;
      for (const { position } of moments) {
        const spot = [position.x, position.z] as const;
        const inside = roomAt([...spot]) > -0.02;
        over ||= !inside && position.y > wallHeight([...spot]) - 0.05;
        // A dugout is open in front.
        const byDugout = Math.abs(position.x) > 11 && Math.abs(position.x) < 32 && spot[1] > -9;
        if (!inside && !over && !byDugout) {
          lost.push(`${spray} at ${speed}, ${angle} up: ${spot}`);
          break;
        }
      }
    }
    expect(lost).toEqual([]);
  });

  it("stops what goes over center field at the hill and the dark wall", () => {
    // Reported: a home run fell through the ground behind center field.
    for (let spray = -10; spray <= 10; spray += 2)
      for (const [angle, speed] of [
        [24, 48],
        [28, 47],
        [32, 48],
        [20, 52],
      ] as const) {
        const moments = hit({ spray, angle, speed });
        const kinds = struck(moments);
        if (!kinds.length) continue;
        expect(["hill", "darkWall", "wall"], `${spray} ${angle} ${speed}`).toContain(kinds[0]);
        const { x, y, z } = last(moments);
        if (kinds.includes("hill")) {
          expect(Math.hypot(x, z)).toBeLessThan(136.5);
          if (roomAt([x, z]) < -0.4) expect(y).toBeGreaterThan(0.5);
        }
      }
  });

  it("keeps a hard foul from the seats with a net that lets the ball drop", () => {
    for (const [spray, angle] of [
      [180, 14],
      [165, 10],
      [200, 12],
      [140, 9],
      [225, 9],
      [114, 9],
      [-114, 9],
    ] as const) {
      const moments = hit({ spray, angle, speed: 45 });
      const first = moments.find(({ touch }) => touch && touch.kind !== "ground")!;
      expect(first.touch!.kind, `${spray}`).toBe("net");
      const { x, z } = first.velocity;
      expect(Math.hypot(x, z), `${spray}`).toBeLessThan(12);
      const end = last(moments);
      expect(roomAt([end.x, end.z]), `${spray}`).toBeGreaterThan(-3.5);
    }
  });

  it("lets a high foul over the net reach the seats", () => {
    const kinds = struck(hit({ spray: 165, angle: 45, speed: 30 }));
    expect(kinds[0]).toBe("seats");
  });

  it("knows a ball off either foul pole", () => {
    for (const side of [-1, 1]) {
      const from: [number, number, number] = [side * 60, 9, -60];
      expect(struck(hit({ spray: side * 45, angle: 5, speed: 40, from }))[0]).toBe("pole");
    }
  });

  it("gives the same path twice", () => {
    const one = () => hit({ spray: 3, angle: 26, speed: 48 });
    expect(one()).toEqual(one());
  });
});
