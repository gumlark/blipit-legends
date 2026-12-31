import { solePoint } from "@blipit/scene3d/motion/reach";
import { getMotionInfo } from "@blipit/scene3d/motion/sample";
import { legBends, momentOf } from "@blipit/scene3d/motion/testProbe";
import { describe, expect, it } from "vitest";

const SIDES = ["l", "r"] as const;

// Reported by Gumlark on 2026-12-22 for the slides, "their feet broke"; the dive had it too.
describe.each([
  ["dive to the forehand", "field_dive", [1.7, 0.35, 0.4]],
  ["dive to the backhand", "field_dive", [-1.5, 0.35, 0.3]],
  ["dive out of a run", "field_layout", [0.2, 0.3, 3.5]],
] as const)("a fielder's %s", (_, motion, target) => {
  it("turns no foot further than an ankle goes, and keeps the shoes out of the ground", () => {
    const { duration } = getMotionInfo(motion);
    for (let t = 0; t < duration; t += 1 / 60) {
      const { pose } = momentOf(motion, t, { side: "R", target: [...target] });
      for (const side of SIDES) {
        const { ankle, footTwist, footTilt } = legBends(pose, side);
        const at = `${side} foot at ${t.toFixed(2)}`;
        expect(ankle, `${at}, up`).toBeLessThan(40);
        expect(ankle, `${at}, pointed`).toBeGreaterThan(-55);
        expect(Math.abs(footTwist), `${at}, turned`).toBeLessThan(35);
        expect(Math.abs(footTilt), `${at}, on its side`).toBeLessThan(35);
        expect(solePoint(pose, side)[1], at).toBeGreaterThan(-0.015);
      }
    }
  });
});
