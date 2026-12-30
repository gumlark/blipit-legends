import { type Ballpark, boundaryAt } from "@blipit/engine";
import { describe, expect, it } from "vitest";

import { parkLayout } from "../components/Diamond/parkLayout";
import { fieldPlan } from "./fieldPlan";

describe("Classic park plans", () => {
  it("keeps the default stadium for absent or invalid profiles", () => {
    expect(fieldPlan()).toBeUndefined();
    expect(fieldPlan({ turf: "synthetic" })).toBeUndefined();
    expect(
      fieldPlan({
        fence: [
          [-45, 60, 2],
          [45, 20, 2],
        ],
      }),
    ).toBeUndefined();
    expect(parkLayout(fieldPlan({ warningTrackWidth: 0 })).warningTrackWidth).toBe(0);
  });

  it("traces both asymmetric poles and the full custom warning track only once", () => {
    const park: Ballpark = {
      fence: [
        [-45, 92, 3],
        [-15.5, 130, 5],
        [0, 125, 2],
        [45, 106, 4],
      ],
      warningTrackWidth: 6,
    };
    const plan = fieldPlan(park);
    expect(fieldPlan(park)).toBe(plan);
    const { wall, leftPole, rightPole, warningTrackWidth, viewBox } = parkLayout(plan);
    expect(warningTrackWidth).toBe(6);
    expect(Math.hypot(...leftPole)).toBeCloseTo(92);
    expect(Math.hypot(...rightPole)).toBeCloseTo(106);
    expect(wall.some(([x, z]) => x < 0 && Math.abs(Math.hypot(x, z) - 130) < 0.001)).toBe(true);
    expect(
      wall.every(
        ([x, z]) =>
          x > viewBox[0] &&
          x < viewBox[0] + viewBox[2] &&
          z > viewBox[1] &&
          z < viewBox[1] + viewBox[3],
      ),
    ).toBe(true);
    expect(Math.max(...wall.map((p) => Math.abs(boundaryAt(p, park).room)))).toBeLessThan(0.01);
  });
});
