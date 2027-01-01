import { describe, expect, it } from "vitest";

import { flagPoles, flying } from "./flags";
import { BATTERS_EYE, distanceToWall } from "./layout";
import { windAlong } from "./wind";

describe("windAlong", () => {
  it.each([
    [0, "out to center field", [0, -1]],
    [90, "to the first-base side", [1, 0]],
    [180, "in from center field", [0, 1]],
    [270, "to the third-base side", [-1, 0]],
  ] as const)("blows %i degrees %s", (degrees, _, [x, z]) => {
    const [alongX, alongZ] = windAlong(degrees);
    expect(alongX).toBeCloseTo(x);
    expect(alongZ).toBeCloseTo(z);
  });
});

describe("flying", () => {
  it("hangs without wind, half flies in a breeze and stands straight out in a strong wind", () => {
    expect(flying(0)).toBe(0);
    expect(flying(3)).toBeLessThan(0.3);
    expect(flying(7)).toBeGreaterThan(0.4);
    expect(flying(20)).toBeGreaterThan(0.95);
  });

  it("only rises with the wind", () => {
    for (let mph = 1; mph <= 20; mph++) expect(flying(mph)).toBeGreaterThan(flying(mph - 1));
  });
});

describe("flags", () => {
  it("stand outside the field, above the wall that batters look at", () => {
    const poles = flagPoles();
    expect(poles.length).toBeGreaterThan(8);
    for (const { foot, height, flag } of poles) {
      expect(distanceToWall(foot[0], foot[2])).toBeLessThan(-BATTERS_EYE.out + 0.5);
      // Hanging down, a flag is as long as it is wide and high together.
      expect(height - 0.25 - flag[0] - flag[1]).toBeGreaterThan(BATTERS_EYE.top);
    }
  });
});
