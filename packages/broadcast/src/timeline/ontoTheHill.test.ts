import { fenceDistance } from "@blipit/scene3d/field/geometry";
import { hillAt } from "@blipit/scene3d/renderer/ballpark/layout";
import { describe, expect, it } from "vitest";

import { ontoTheHill } from "./ontoTheHill";

const fence = fenceDistance(0);

describe("a home run to center field", () => {
  it("drops from the dark wall and lies on the hill before it", () => {
    for (const up of [3, 7, 12]) {
      const falls = ontoTheHill(5, [1, up, -fence - 13.95])!;
      const [x, y, z] = falls.to;
      expect(y - hillAt(x, z)!).toBeCloseTo(0.0368, 4);
      expect(-z).toBeLessThan(fence + 13.9);
      expect(falls.t1).toBeGreaterThan(5);
      expect(falls.t1).toBeLessThan(6.5);
    }
  });

  it("stays where it lies on the hill", () => {
    const [x, z] = [2, -fence - 6];
    const { to } = ontoTheHill(5, [x, hillAt(x, z)! + 0.04, z])!;
    expect(to[0]).toBeCloseTo(x, 3);
    expect(to[2]).toBeCloseTo(z, 3);
  });

  it("is no business of the hill anywhere else", () => {
    expect(ontoTheHill(5, [0, 2, -fence + 3])).toBeNull();
    expect(ontoTheHill(5, [70, 5, -90])).toBeNull();
  });
});
