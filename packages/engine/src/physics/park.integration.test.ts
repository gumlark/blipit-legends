import { describe, expect, it } from "vitest";

import type { Ballpark } from "../contract";
import { environmentImpact } from "./environment";
import { lungeReach, REACH } from "./move";

const park: Ballpark = {
  fence: [
    [-45, 94, 4],
    [0, 90, 3],
    [45, 120, 1],
  ],
  warningTrackWidth: 4,
};

describe("a fielder and the ball in the same park", () => {
  it("uses the supplied fence when planning a leap", () => {
    expect(lungeReach("leap", [0, -89], park)).toBe(REACH.fence);
    expect(lungeReach("leap", [0, -89])).toBe(REACH.leap);
  });

  it("uses the same wall to place warning track material and judge a fly", () => {
    const landing = (depth: number) =>
      environmentImpact({
        from: { x: 0, y: 0.02, z: -depth },
        to: { x: 0, y: -0.02, z: -depth },
        velocity: { x: 0, y: -4, z: 0 },
        spin: { x: 0, y: 0, z: 0 },
        landed: false,
        park,
      });
    expect(landing(85)?.velocity.y).toBeCloseTo(1.6, 6);
    expect(landing(87)?.velocity.y).toBeCloseTo(2.2, 6);
    const fly = (y: number) =>
      environmentImpact({
        from: { x: 0, y, z: -89.9 },
        to: { x: 0, y, z: -90.1 },
        velocity: { x: 0, y: 0, z: -20 },
        spin: { x: 0, y: 0, z: 0 },
        landed: false,
        park,
      });
    expect(fly(2.99)?.how).toBe("rebound");
    expect(fly(3.01)?.how).toBe("fence");
  });
});
