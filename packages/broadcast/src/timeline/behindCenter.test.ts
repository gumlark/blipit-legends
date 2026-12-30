import { BALL_RADIUS, fenceDistance, type Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { LAWN, lawnHeight } from "@blipit/scene3d/field/lawn";
import { BATTERS_EYE, distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { outOfSight } from "@blipit/scene3d/renderer/scene/comingDown";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { describe, expect, it } from "vitest";

import { behindCenter } from "./behindCenter";

/** Radians from straight center, and metres past the fence where it would reach height 0. */
const hit = (angle: number, past: number, hang = 5) => {
  const metres = fenceDistance(angle) + past;
  const to: Vec3 = [Math.sin(angle) * metres, 0.04, -Math.cos(angle) * metres];
  return flight(0, hang, [0, 1, 0], to);
};

describe("a home run to straight center", () => {
  it("lands on the grass or meets the big wall, and never goes through either", () => {
    const seen = { grass: 0, wall: 0 };
    for (let angle = -0.18; angle <= 0.181; angle += 0.03)
      for (let past = 3; past < 24; past += 1.5) {
        const words = `${angle.toFixed(2)} ${past}`;
        const lies = behindCenter([hit(angle, past)], 3)!;
        expect(lies, words).not.toBeNull();
        for (const [i, leg] of lies.flies.entries()) {
          if (i) expect(leg.from, words).toEqual(lies.flies[i - 1]!.to);
          for (let t = leg.t0; t <= leg.t1; t += 0.02) {
            const [x, y, z] = flightPosition(leg, t);
            const out = -distanceToWall(x, z);
            if (out < LAWN[0].out) continue;
            expect(out, words).toBeLessThan(BATTERS_EYE.out + 0.3);
            expect(y - groundHeight(x, z), words).toBeGreaterThan(-0.05);
          }
        }
        seen[lies.flies.length === 2 ? "grass" : "wall"]++;
        const [x, y, z] = lies.at;
        expect(y, words).toBeCloseTo(lawnHeight(x, z)! + BALL_RADIUS);
        const { t: t0, at } = lies;
        const dead = { t0, t1: t0 + 1, kind: "dead", at } as const;
        expect(outOfSight({ ball: [...lies.flies, dead] }, t0 + 0.5)).toBe(false);
      }
    expect(Math.min(seen.grass, seen.wall)).toBeGreaterThan(10);
  });

  it("keeps the bounces that the engine worked out, and lies down after them", () => {
    const at = (out: number, up: number): Vec3 => {
      const z = -fenceDistance(0) - out;
      return [0, lawnHeight(0, z)! + BALL_RADIUS + up, z];
    };
    const flies = [flight(3, 4, [0, 20, -100], at(5, 0)), flight(4, 4.6, at(5, 0), at(7, 0.3))];
    const lies = behindCenter(flies, 3.5)!;
    expect(lies.flies.slice(0, 2)).toEqual(flies);
    expect(lies.at).toEqual(at(7, 0).map((v) => expect.closeTo(v, 5)));
    expect(lies.t).toBeCloseTo(4.85, 1);
  });

  it("is left alone over the seats, over the wall, and where it stays in the park", () => {
    expect(behindCenter([hit(0.4, 12)], 3)).toBeNull();
    expect(behindCenter([hit(0, 60)], 3)).toBeNull();
    expect(behindCenter([hit(0, -10)], 3)).toBeNull();
  });
});

it("knows how high the grass is only where it grows", () => {
  const behind = (angle: number, out: number) => {
    const metres = fenceDistance(angle) + out;
    return [Math.sin(angle) * metres, -Math.cos(angle) * metres] as const;
  };
  expect(groundHeight(...behind(0, 8))).toBeCloseTo(2.2, 1);
  expect(groundHeight(...behind(0.15, 13.9))).toBeCloseTo(2.6, 1);
  expect(lawnHeight(...behind(0, -1))).toBeNull();
  expect(lawnHeight(...behind(0.25, 8))).toBeNull();
  expect(groundHeight(0, -100)).toBe(0);
});
