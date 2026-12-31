import { describe, expect, it } from "vitest";

import { getMotionInfo, sampleMotion } from "./sample";
import { momentOf } from "./testProbe";
import type { MotionParams, PitchingForm } from "./types";
import { sub } from "./vec";

const USUAL: PitchingForm = {
  slot: 0,
  kick: 0.35,
  coil: 0,
  hands: 0,
  follow: 0.5,
  carries: 0,
  leg: 0,
};
const params = (form: Partial<PitchingForm>, style: number): MotionParams => ({
  side: "R",
  style,
  form: { ...USUAL, ...form },
});
const DELIVERIES = ["pitch_windup", "pitch_stretch"] as const;
const PEOPLE = [0.1, 0.6];
const EXTREMES: Partial<PitchingForm>[] = [
  { slot: -1 },
  { slot: 1 },
  { slot: 1, hands: 1, kick: 1, coil: 1, follow: 1 },
  { slot: 0, kick: 1, leg: 1, carries: 1, coil: 1 },
  { slot: 0, kick: 0.75, coil: 0 },
  { slot: 0, kick: 0.75, coil: 1 },
  { slot: 0.5, kick: 0, leg: 1, carries: -1, hands: 1 },
  { slot: -1, hands: 1, kick: 0, coil: 1, follow: 0 },
];

describe.each(DELIVERIES)("%s in a pitcher's own form", (name) => {
  const { duration, markers } = getMotionInfo(name);
  const release = markers.release!;

  it.each(PEOPLE)(
    "lets go of it higher and closer to the head with a higher slot (%s)",
    (style) => {
      const at = [-1, -0.5, 0, 0.5, 1].map((slot) => {
        const { joints } = momentOf(name, release, params({ slot }, style));
        const [x, y] = sub(joints.hand_r, joints.upperarm_r);
        return (Math.atan2(y, -x) * 180) / Math.PI;
      });
      // From level with the shoulder to straight up.
      expect(at[0]).toBeLessThan(20);
      expect(at[4]).toBeGreaterThan(70);
      at.slice(1).forEach((degrees, i) => expect(degrees).toBeGreaterThan(at[i] + 8));
    },
  );

  it("lifts the knee as high as it is his way to", () => {
    const highest = (kick: number): number => {
      let most = 0;
      for (let t = 0; t < release; t += 0.02)
        most = Math.max(most, sampleMotion(name, t, params({ kick }, 0.1)).footL[1]);
      return most;
    };
    expect(highest(0.35)).toBeGreaterThan(highest(0) + 0.08);
    expect(highest(1)).toBeGreaterThan(highest(0.35) + 0.15);
  });

  it.each(EXTREMES)("never has a knee or a foot jump: %o", (form) => {
    for (const style of PEOPLE) {
      let last: ReturnType<typeof momentOf>["joints"] | null = null;
      for (let t = 0; t < duration; t += 1 / 60) {
        const { joints } = momentOf(name, t, params(form, style));
        for (const joint of ["calf_l", "calf_r", "foot_l", "foot_r"] as const)
          if (last) expect(Math.hypot(...sub(joints[joint], last[joint]))).toBeLessThan(0.17);
        last = joints;
      }
    }
  });

  it.each(EXTREMES)("moves smoothly, with no hand through the head: %o", (form) => {
    for (const style of PEOPLE) {
      let last: number[] | null = null;
      for (let t = 0; t < duration; t += 1 / 120) {
        const { joints } = momentOf(name, t, params(form, style));
        for (const hand of [joints.hand_l, joints.hand_r])
          expect(Math.hypot(...sub(hand, joints.head))).toBeGreaterThan(0.17);
        const { hand_r: hand } = joints;
        // A hand at release goes about 20 metres a second.
        if (last) expect(Math.hypot(...hand.map((v, i) => v - last![i]))).toBeLessThan(0.24);
        last = [...hand];
      }
    }
  });
});

it("takes both hands over the head before the kick when that is his way", () => {
  const over = (hands: number): number => {
    let most = -1;
    for (let t = 0; t < 1.2; t += 0.02) {
      const { joints } = momentOf("pitch_windup", t, params({ hands }, 0.1));
      most = Math.max(most, Math.min(joints.hand_l[1], joints.hand_r[1]) - joints.head[1]);
    }
    return most;
  };
  expect(over(0)).toBeLessThan(0);
  expect(over(1)).toBeGreaterThan(0.1);
});

it("kicks a straight leg out farther than one that hangs from the knee", () => {
  const reach = (leg: number): number => {
    let most = 0;
    for (let t = 0; t < 1.4; t += 0.02) {
      const { joints } = momentOf("pitch_windup", t, params({ leg }, 0.1));
      const [x, , z] = sub(joints.foot_l, joints.thigh_l);
      if (joints.foot_l[1] > 0.4) most = Math.max(most, Math.hypot(x, z));
    }
    return most;
  };
  expect(reach(1)).toBeGreaterThan(reach(0) + 0.12);
});

it("waits with the hands where he always has them, and starts from there", () => {
  const height = (carries: number, name: "pitch_set" | "pitch_windup"): number =>
    momentOf(name, 0, params({ carries }, 0.1)).joints.hand_l[1];
  for (const name of ["pitch_set", "pitch_windup"] as const) {
    expect(height(1, name)).toBeGreaterThan(height(0, name) + 0.12);
    expect(height(-1, name)).toBeLessThan(height(0, name) - 0.12);
  }
  expect(Math.abs(height(1, "pitch_set") - height(1, "pitch_windup"))).toBeLessThan(0.04);
  // And comes set there after the sign.
  const nod = momentOf(
    "pitch_sign_nod",
    getMotionInfo("pitch_sign_nod").duration,
    params({ carries: 1 }, 0.1),
  );
  expect(Math.abs(nod.joints.hand_l[1] - height(1, "pitch_set"))).toBeLessThan(0.04);
});
