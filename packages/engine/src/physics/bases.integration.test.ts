import { meet } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { Bag, GroundSpot } from "../contract";
import { BASE_MIDDLE, fromBase, reachesBase, reachOver, wayTo } from "./bases";
import type { BatPhysics } from "./batPhysics";
import { HOME } from "./field";

let solver: BatPhysics;
let rapier: BatPhysics;
beforeAll(async () => {
  [solver] = await Promise.all([loadPhysics(), R.init()]);
  rapier = { ...solver, meet: (a, b, seconds) => meet(R, a, b, seconds) };
});

const BAGS: readonly Bag[] = [1, 2, 3, 4];

describe("the bases as they lie in the ballpark", () => {
  it("is touched at its outline, from every side, by Rapier and without it", () => {
    for (const bag of BAGS) {
      const [mx, mz] = BASE_MIDDLE[bag];
      for (let i = 0; i < 24; i++) {
        const [s, c] = [Math.sin((i * Math.PI) / 12), Math.cos((i * Math.PI) / 12)];
        // Past the middle on either side as well, not only straight at it.
        const aside = ((i % 5) - 2) * 0.05;
        const from: GroundSpot = [mx + s - c * aside, mz + c + s * aside];
        const velocity: GroundSpot = [-5 * s, -5 * c];
        const limb = { from, velocity, radius: 0.043 };
        for (const physics of [rapier, solver]) {
          const seconds = reachesBase(physics, bag, limb, 0.5);
          expect(seconds).toBeDefined();
          const at: GroundSpot = [
            from[0] + velocity[0] * seconds!,
            from[1] + velocity[1] * seconds!,
          ];
          // The rounded tip sinks a little over the flat plate before it touches.
          const least = bag === 4 ? 0.02 : 0.0425;
          expect(fromBase(at, bag)).toBeGreaterThan(least);
          expect(fromBase(at, bag)).toBeLessThan(0.0435);
          expect(reachesBase(physics, bag, limb, seconds! - 0.002)).toBeUndefined();
        }
      }
    }
  });

  it("is touched by a shoe that stands beside it exactly as near as Rapier says", () => {
    const radius = 0.055;
    for (const bag of BAGS) {
      const [mx, mz] = BASE_MIDDLE[bag];
      const over = reachOver(bag, radius);
      expect(over).toBeCloseTo(bag === 4 ? 0.0343 : radius, 4);
      // Off the front of the plate, and off the corner of the others that looks at home.
      const edge = bag === 4 ? 0.2159 : 0.2286 * Math.SQRT2;
      for (const physics of [rapier, solver])
        for (const [off, touched] of [
          [over - 0.002, true],
          [over + 0.002, false],
        ] as const) {
          const from: GroundSpot = [mx, bag === 4 ? mz - edge - off : mz + edge + off];
          expect(fromBase(from, bag)).toBeCloseTo(off, 6);
          const seconds = reachesBase(physics, bag, { from, velocity: [0, 0], radius }, 0.02);
          expect(seconds !== undefined, `base ${bag}, ${off} m`).toBe(touched);
        }
    }
  });

  it("isn't touched by a hand that goes past it or stops short, and is by one that lies on it", () => {
    for (const physics of [rapier, solver]) {
      for (const bag of BAGS) {
        const { dx, dz } = wayTo(bag, 1);
        const [x, z] = BASE_MIDDLE[bag];
        const beside = { from: [x - dx - dz * 0.6, z - dz + dx * 0.6] as const, radius: 0.043 };
        expect(
          reachesBase(physics, bag, { ...beside, velocity: [dx * 9, dz * 9] }, 0.3),
        ).toBeUndefined();
        expect(
          reachesBase(physics, bag, { from: [x, z], velocity: HOME, radius: 0.043 }, 0.02),
        ).toBe(0);
      }
    }
  });
});
