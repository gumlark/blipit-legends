import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { getMotionInfo, sampleMotion } from "@blipit/scene3d/motion";
import { dot, normalize } from "@blipit/scene3d/motion/vec";
import { expect, it } from "vitest";

/** Degrees from the palm to where the ball comes from. A pocket lies a little inside of the palm. */
const degrees = (palm: Vec3, ball: Vec3): number =>
  (Math.acos(Math.min(1, dot(normalize(palm), normalize(ball)))) * 180) / Math.PI;
const MOST = 75;

it("turns it on a dive to the backhand, with either hand", () => {
  const catchAt = getMotionInfo("field_dive").markers.catch!;
  for (const side of ["R", "L"] as const) {
    const out = side === "R" ? -1.5 : 1.5;
    const pose = sampleMotion("field_dive", catchAt, { side, target: [out, 0.35, 0.3] });
    expect(degrees(side === "R" ? pose.palmL : pose.palmR, [0, 0.4, 0.9])).toBeLessThan(MOST);
  }
});
