import { describe, expect, it } from "vitest";

import { BASES, fenceDistance, type GroundPoint } from "../../field/geometry";
import { surfaceAt } from "./surface";

const FT = 0.3048;
/** `along` metres up the first-base line and `off` metres into fair ground. */
const byFirstBaseLine = (along: number, off: number): GroundPoint => [
  (along - off) * Math.SQRT1_2,
  -(along + off) * Math.SQRT1_2,
];

describe("surfaceAt", () => {
  it.each<[string, GroundPoint]>([
    ["behind the plate", [0.4, 1.5]],
    ["on the mound", [0, -18.4]],
    ["between first and second", [14, -30]],
    ["just past second base", [0, -41]],
    ["beside the line to first", byFirstBaseLine(12, 0.6)],
    ["on the warning track beside a dugout", [-71, -66]],
    ["on the warning track", [0, -(fenceDistance(0) - 2)]],
  ])("is dirt %s", (_, spot) => expect(surfaceAt(spot)).toBe("dirt"));

  it("is dirt around every base", () => {
    for (const [x, z] of BASES) expect(surfaceAt([x * 0.97, z - 0.6]), `${x}, ${z}`).toBe("dirt");
  });

  it.each<[string, GroundPoint]>([
    ["in front of the plate", [0, -7]],
    ["behind the mound", [0, -24]],
    ["in center field", [0, -80]],
    ["in left field", [-35, -55]],
    ["in foul ground", [20, -5]],
  ])("is grass %s", (_, spot) => expect(surfaceAt(spot)).toBe("grass"));

  it("is chalk on both foul lines, from the plate to the wall, and nowhere beside them", () => {
    for (const along of [5, 15, 24, 26, 50, 85]) {
      const [x, z] = byFirstBaseLine(along, 0.05);
      expect(surfaceAt([x, z]), `right, ${along} m`).toBe("chalk");
      expect(surfaceAt([-x, z]), `left, ${along} m`).toBe("chalk");
      for (const off of [-0.03, 0.14])
        expect(surfaceAt(byFirstBaseLine(along, off)), `${off} m off at ${along}`).not.toBe(
          "chalk",
        );
    }
    expect(surfaceAt(byFirstBaseLine(0.8, 0.05))).toBe("dirt");
  });

  it("has a running lane on the way to first, and none on the way to third", () => {
    const [x, z] = byFirstBaseLine(20, -3 * FT);
    expect(surfaceAt([x, z])).toBe("chalk");
    expect(surfaceAt([-x, z])).toBe("dirt");
    expect(surfaceAt(byFirstBaseLine(8, -3 * FT))).toBe("dirt");
  });

  it("keeps the grass of the infield a yard off the lines", () => {
    expect(surfaceAt(byFirstBaseLine(14, 2.5 * FT))).toBe("dirt");
    expect(surfaceAt(byFirstBaseLine(14, 4 * FT))).toBe("grass");
  });
});
