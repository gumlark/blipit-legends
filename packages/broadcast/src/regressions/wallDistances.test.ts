import { fenceDistance } from "@blipit/engine";
import { angleOf, wallAt } from "@blipit/scene3d/renderer/ballpark/layout";
import { WALL_DISTANCES } from "@blipit/scene3d/renderer/ballpark/wallDistances";
import { expect, it } from "vitest";

const FEET = 0.3048;

/** Asked for: distances on the wall. They are the ones that a home run has to clear. */
it("paints the distances of the fence that the game plays with", () => {
  const degrees = [-45, -24, 0, 24, 45];
  WALL_DISTANCES.forEach(({ feet, u }, i) => {
    expect(Math.abs(fenceDistance(degrees[i]!) / FEET - feet)).toBeLessThan(0.6);
    // The number is where that distance is. By a pole it stands a step beside it.
    const { x, z } = wallAt(u);
    expect(Math.abs(Math.hypot(x, z) / FEET - feet)).toBeLessThan(4);
    expect(Math.abs((angleOf(x, z) * 180) / Math.PI - degrees[i]!)).toBeLessThan(1.5);
  });
});
