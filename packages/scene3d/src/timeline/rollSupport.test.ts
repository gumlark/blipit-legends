import { describe, expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { supportElbow } from "./rollSupport";

describe("a planted arm during the roll", () => {
  it.each([-1, 1])("keeps the elbow on its own side of the shoulder to hand line (%i)", (side) => {
    const direction = supportElbow([0, 0.1, 0], {
      joint: [0.2, -0.06, side * 0.12],
      bend: [0, -0.8, side * 0.6],
      end: [0.4, 0.1, 0],
    });
    expect(Math.hypot(...direction)).toBeCloseTo(1, 10);
    expect(direction[0]).toBeCloseTo(0, 10);
    expect(0.1 + 0.2 * direction[1]).toBeCloseTo(0.04, 10);
    expect(side * direction[2]).toBeGreaterThan(0);
  });

  it("leaves an arm above the ground alone", () => {
    const bend: Vec3 = [0, 0, 1];
    expect(supportElbow([0, 0.2, 0], { joint: [0.2, 0.2, 0.2], bend, end: [0.4, 0.2, 0] })).toEqual(
      bend,
    );
  });

  it("does not spin a vertical arm around its axis", () => {
    const bend: Vec3 = [1, 0, 0];
    expect(supportElbow([0, 0.32, 0], { joint: [0.2, 0.02, 0], bend, end: [0, 0, 0] })).toEqual(
      bend,
    );
  });
});
