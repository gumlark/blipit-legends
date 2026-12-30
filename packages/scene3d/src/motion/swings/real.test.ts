import { afterAll, describe, expect, it } from "vitest";

import { getMotionInfo, sampleMotion } from "../index";
import type { MotionParams } from "../types";
import { dropRealSwings, loadRealSwings } from "./real";

const impact = {
  pivot: [0, 0.6, 0.1],
  direction: [0, 0, 1],
  omega: [0, -30, 0],
  gripOffset: 0.1,
} as const;

afterAll(dropRealSwings);

describe.each(["R", "L"] as const)("a swing by forces, %s", (side) => {
  const params: MotionParams = { side, style: 0.5, target: [0, 0.55, 0.55], impact };
  const { contact = 0 } = getMotionInfo("bat_swing", params).markers;
  const swing = () =>
    Array.from({ length: 100 }, (_, i) =>
      sampleMotion("bat_swing", contact - 0.45 + i / 120, params),
    );

  it("is off until asked for, and leaves the engine's bat where it was", async () => {
    dropRealSwings();
    const today = sampleMotion("bat_swing", contact, params);
    expect(today.blades).toBeUndefined();
    await loadRealSwings();
    const real = sampleMotion("bat_swing", contact, params);
    expect(real.blades).toBeDefined();
    real.batDir?.forEach((v, i) => expect(v).toBeCloseTo(today.batDir?.[i] ?? NaN, 2));
    real.handL.forEach((v, i) => expect(Math.abs(v - today.handL[i])).toBeLessThan(0.1));
  });

  it("hands over from today's swing and back without a jump", async () => {
    await loadRealSwings();
    const poses = swing();
    for (let i = 1; i < poses.length; i++) {
      for (const part of ["pelvis", "footL", "footR"] as const) {
        const step = Math.hypot(...poses[i][part].map((v, k) => v - poses[i - 1][part][k]));
        expect(step, `${part} at ${i}`).toBeLessThan(0.05);
      }
    }
  });
});
