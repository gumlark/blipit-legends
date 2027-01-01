import { afterAll, describe, expect, it } from "vitest";

import { getMotionInfo, jointsOf, loadPracticeMotion, sampleMotion } from "../index";
import type { MotionParams } from "../types";
import { dropRealSwings, learnedSwing, loadRealSwings } from "./real";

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

  it("keeps the chosen drill independent of the optional broadcast table", async () => {
    dropRealSwings();
    const drill = { ...params, impact: { ...impact, drill: true } };
    const sample = (p: MotionParams) =>
      [-0.034, 0, 0.034, 0.1].map((dt) => sampleMotion("bat_swing", contact + dt, p));
    const ordinary = sample(params);
    await loadPracticeMotion();
    const measured = sample(drill);
    expect(measured[1].blades).toBeDefined();
    expect(sample(params)).toEqual(ordinary);
    await loadRealSwings();
    expect(sample(drill)).toEqual(measured);
    expect(sample(params)[1].blades).toBeDefined();
    expect(sample(params)).not.toEqual(measured);
    dropRealSwings();
    expect(sample(params)).toEqual(ordinary);
    expect(sample(drill)).toEqual(measured);
  });

  it("leaves a bunt and a swing without a measured bat alone", async () => {
    dropRealSwings();
    const before = () => [
      sampleMotion("bat_bunt", contact, params),
      sampleMotion("bat_swing", contact, { side, style: params.style, target: params.target }),
    ];
    const recorded = before();
    await loadRealSwings();
    expect(before()).toEqual(recorded);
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

describe("the feet and body of a swing by forces", () => {
  it("keep the top hand on the handle where the bat is moved onto the engine's", async () => {
    await loadRealSwings();
    const params: MotionParams = { side: "R", style: 0.5, target: [0, 0.55, 0.55], impact };
    const { contact = 0 } = getMotionInfo("bat_swing", params).markers;
    const drawn = sampleMotion("bat_swing", contact, params);
    const own = learnedSwing(0, params.target!);
    // How far up the handle the top hand is, and how far off its middle line.
    const onHandle = ({ handL, handR, batDir }: typeof own) => {
      const from = handR.map((v, i) => v - handL[i]);
      const up = from.reduce((n, v, i) => n + v * batDir![i], 0);
      return [up, Math.hypot(...from.map((v, i) => v - batDir![i] * up))];
    };
    onHandle(drawn).forEach((v, i) => expect(v).toBeCloseTo(onHandle(own)[i], 2));
  });

  it.each(["R", "L"] as const)("hands the %s swing over and back without a jump", async (side) => {
    await loadRealSwings();
    const params: MotionParams = { side, style: 0.5, target: [0, 0.55, 0.55], impact };
    const { contact = 0 } = getMotionInfo("bat_swing", params).markers;
    const at = (t: number) => sampleMotion("bat_swing", contact + t, params);
    const joints = (t: number) => jointsOf(at(t));
    expect(at(-0.28).learned).toBeCloseTo(0.5);
    expect(at(-0.32 + 35 / 60 - 0.1).learned).toBeCloseTo(0.5);
    // Where the learned swing starts, and where it ends.
    for (const edge of [-0.32, -0.32 + 35 / 60]) {
      const [before, after] = [joints(edge - 1e-4), joints(edge + 1e-4)];
      for (const bone of [
        "upperarm_l",
        "upperarm_r",
        "ball_l",
        "ball_r",
        "head",
        "pelvis",
      ] as const)
        expect(Math.hypot(...before[bone].map((v, i) => v - after[bone][i]))).toBeLessThan(0.005);
    }
  });

  it("stay near the ground and move smoothly for either hand and any spot", async () => {
    await loadRealSwings();
    for (const side of ["R", "L"] as const)
      for (const height of [0.45, 0.6, 0.75])
        for (const out of [0.4, 0.55, 0.75]) {
          const params: MotionParams = { side, style: 0.5, target: [0, height, out], impact };
          const { contact = 0 } = getMotionInfo("bat_swing", params).markers;
          const rear = side === "R" ? "ball_r" : "ball_l";
          let before: ReturnType<typeof jointsOf> | null = null;
          for (let t = contact - 0.45; t < contact + 0.4; t += 1 / 120) {
            const joints = jointsOf(sampleMotion("bat_swing", t, params));
            // The ball of the back foot: 3 cm up is standing on it, and a toe may drag a little.
            expect(joints[rear][1]).toBeLessThan(0.1);
            if (before)
              for (const bone of ["ball_r", "ball_l", "calf_r", "calf_l", "head", "pelvis", "upperarm_l", "upperarm_r"] as const)
                expect(Math.hypot(...joints[bone].map((v, i) => v - before![bone][i]))).toBeLessThan(0.08); // prettier-ignore
            before = joints;
          }
        }
    dropRealSwings();
  }, 60_000);
});
