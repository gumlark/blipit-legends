import { expect, it } from "vitest";

import type { Vec3 } from "../field/geometry";
import { solePoint } from "./reach";
import { batSweetSpot, getMotionInfo } from "./sample";
import { BAT, GRIP, handPoint } from "./skeleton";
import { angleBetween, distance, footDrift, type Moment, momentOf, play } from "./testProbe";
import { addScaled } from "./vec";

const contact = getMotionInfo("bat_bunt").markers.contact!;

// The whole-roster mechanics suite exercises the un-aimed clip. A low pitch
// changes both knees and both wrists throughout the reach, even between keys.
it.each(["R", "L"] as const)("keeps the %s low reach and recovery continuous", (side) => {
  const params = { side, style: 0.5 };
  const target: Vec3 = [side === "R" ? 0.24 : -0.24, 0.58, 0.95];
  for (const moments of [
    play("bat_bunt", { ...params, target }),
    play("bat_bunt_recover", params),
  ]) {
    let wrist = 0;
    let turn = 0;
    for (const [i, { pose, joints, rotations, t }] of moments.entries()) {
      wrist = Math.max(
        wrist,
        distance(joints.hand_l, pose.handL),
        distance(joints.hand_r, pose.handR),
      );
      if (!i) continue;
      const prev = moments[i - 1];
      for (const bone of [
        "hand_l",
        "hand_r",
        "upperarm_l",
        "upperarm_r",
        "lowerarm_l",
        "lowerarm_r",
      ] as const) {
        turn = Math.max(turn, angleBetween(rotations[bone], prev.rotations[bone]) / (t - prev.t));
      }
    }
    const slip = Math.max(footDrift(moments, "l"), footDrift(moments, "r"));
    expect(wrist).toBeLessThan(0.03);
    expect(slip).toBeLessThan(0.02);
    expect(turn).toBeLessThan(45);
  }
});

// Measure from the solved wrists. The authored targets alone can hide a short arm.
const hands = ({ pose, joints }: Moment, side: "L" | "R") => {
  const l = handPoint("l", { wrist: joints.hand_l, dir: pose.handDirL, palm: pose.palmL }, GRIP);
  const r = handPoint("r", { wrist: joints.hand_r, dir: pose.handDirR, palm: pose.palmR }, GRIP);
  return side === "R" ? { bottom: l, top: r } : { bottom: r, top: l };
};

it.each(["R", "L"] as const)(
  "squares from the %s box and holds the barrel above the hands",
  (side) => {
    const sign = side === "R" ? 1 : -1;
    for (const height of [0.92, 1, 1.08]) {
      const contactAt = (level: number) => {
        const target: Vec3 = [(sign * 0.24) / height, level, 0.95 / height];
        const params = { side, style: 0.5, target };
        const set = momentOf("bat_bunt", contact - 0.32, params);
        const hit = momentOf("bat_bunt", contact, params);
        const { bottom, top } = hands(hit, side);
        const axis = hit.pose.batDir!;
        const barrel = batSweetSpot(hit.pose, side)!;

        expect(hands(set, side).bottom[1]).toBeGreaterThan(0.95);
        expect(sign * set.pose.pelvisRot[0]).toBeGreaterThan(Math.PI / 4);
        expect(axis[1]).toBeGreaterThan(0.04);
        expect(axis[1]).toBeLessThan(0.34);
        expect(distance(barrel, target)).toBeLessThan(0.01);
        expect(distance(addScaled(bottom, axis, BAT.sweetSpot), target)).toBeLessThan(0.02);
        expect(distance(addScaled(bottom, axis, 0.42), top)).toBeLessThan(0.025);
        expect(distance(top, barrel) * height).toBeGreaterThan(0.16);
        for (const foot of ["l", "r"] as const) {
          const sole = ({ joints, pose }: Moment) =>
            solePoint({ ...pose, footL: joints.foot_l, footR: joints.foot_r }, foot);
          expect(distance(sole(set), sole(hit))).toBeLessThan(0.015);
        }
        return hit.pose.pelvis[1];
      };
      const low = contactAt(0.58);
      const high = contactAt(0.98);
      expect(high - low).toBeGreaterThan(0.1);
    }
  },
);

it.each(["R", "L"] as const)(
  "joins the %s bunt to recovery and back to rest without a foot or wrist jump",
  (side) => {
    const params = { side, style: 0.5 };
    const end = momentOf("bat_bunt", getMotionInfo("bat_bunt").duration, params);
    const start = momentOf("bat_bunt_recover", 0, params);
    const recovered = momentOf(
      "bat_bunt_recover",
      getMotionInfo("bat_bunt_recover").duration,
      params,
    );
    const rest = momentOf("bat_rest", 0, params);
    for (const [before, after] of [
      [end, start],
      [recovered, rest],
    ]) {
      for (const bone of ["foot_l", "foot_r", "hand_l", "hand_r"] as const) {
        expect(distance(before.joints[bone], after.joints[bone])).toBeLessThan(0.01);
      }
      expect(distance(before.pose.batDir!, after.pose.batDir!)).toBeLessThan(0.01);
    }
  },
);
