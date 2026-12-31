import { meet } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import { BASE_MIDDLE, fromBase, wayTo } from "./bases";
import type { BatPhysics } from "./batPhysics";
import { BAG_AT } from "./field";

let solver: BatPhysics;
let rapier: BatPhysics;
beforeAll(async () => {
  [solver] = await Promise.all([loadPhysics(), R.init()]);
  rapier = { ...solver, meet: (a, b, seconds) => meet(R, a, b, seconds) };
});

describe("the bases as they lie in the ballpark", () => {
  it("has first, third and home in fair ground, up to the foul line, and second on its corner", () => {
    for (const bag of [1, 3, 4] as const) {
      const [x, z] = BASE_MIDDLE[bag];
      expect(Math.abs(x)).toBeLessThan(-z);
      // The corner where the base paths meet belongs to it. A step into foul ground doesn't.
      const [cx, cz] = BAG_AT[bag];
      expect(fromBase([cx, cz], bag)).toBeCloseTo(0, 9);
      expect(fromBase([cx + Math.sign(cx) * 0.1, cz + (bag === 4 ? 0.1 : 0)], bag)).toBeGreaterThan(
        0.05,
      );
    }
    expect(BASE_MIDDLE[2]).toEqual(BAG_AT[2]);
  });

  it("puts the near side of first 18 inches before the corner, for whoever runs up the line", () => {
    const { along, across } = wayTo(1, 1);
    expect(along).toBeCloseTo(-0.2286, 6);
    expect(Math.abs(across)).toBeCloseTo(0.2286, 6);
    // Back to first from second he has the same 90 feet less 18 inches.
    expect(wayTo(1, -1).along).toBeCloseTo(-0.2286, 6);
    // Up the middle to second, half of it.
    expect(wayTo(2, 1).along).toBeCloseTo(0, 9);
  });
});
