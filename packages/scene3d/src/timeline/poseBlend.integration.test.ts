import { describe, expect, it } from "vitest";

import { getMotionInfo, sampleMotion } from "../motion";
import { REST_SKELETON } from "../motion/skeleton";
import { jointPositions, solvePose } from "../motion/solver";
import { ALL_MOTIONS, angleBetween, armOutsideOf, bodyOf } from "../motion/testProbe";
import type { BodyPose } from "../motion/types";
import { blendPoses } from "./poseBlend";

const SIDES = ["l", "r"] as const;
/** Presses on the chest at most, unless the movement itself has the arm closer. */
const INSIDE = 0.7;
const STEPS = 20;

const poseOf = (name: (typeof ALL_MOTIONS)[number], at: "start" | "end"): BodyPose => {
  const t = at === "start" ? 0 : getMotionInfo(name).duration;
  return sampleMotion(name, t, { side: "R", style: 0.5 });
};

const armsOf = ({ rotations }: ReturnType<typeof bodyOf>) =>
  SIDES.map((side) => rotations[`upperarm_${side}`]);

/** Many movements start or end in exactly the same pose, so each pose is tried only once. */
const poses = (at: "start" | "end") => {
  const found = new Map<string, { names: string[]; pose: BodyPose }>();
  for (const name of ALL_MOTIONS) {
    const pose = poseOf(name, at);
    const key = JSON.stringify(pose);
    const alike = found.get(key);
    if (alike) alike.names.push(name);
    else found.set(key, { names: [name], pose });
  }
  return [...found.values()].map(({ names, pose }) => {
    const body = bodyOf(pose);
    const near = SIDES.map((side) => armOutsideOf(body, side));
    return { name: names[0], names: names.join(", "), pose, near, arms: armsOf(body) };
  });
};

describe("going from any movement to any other", () => {
  const [ends, starts] = [poses("end"), poses("start")];

  it.each(ends.map(({ names }) => names))("from %s, arms go round the body", (names) => {
    const from = ends.find((end) => end.names === names)!;
    const wrong: string[] = [];
    for (const to of starts) {
      const least = SIDES.map((_, i) => Math.min(INSIDE, from.near[i], to.near[i]));
      let last = from.arms;
      for (let n = 1; n <= STEPS; n += 1) {
        const body = bodyOf(blendPoses(from.pose, to.pose, n / STEPS));
        const arms = armsOf(body);
        SIDES.forEach((side, i) => {
          const near = armOutsideOf(body, side);
          if (near < least[i] - 0.02)
            wrong.push(`${to.name} ${side} ${near.toFixed(2)} at ${n / STEPS}`);
          const jump = (angleBetween(last[i], arms[i]) * 180) / Math.PI;
          if (jump > 45) wrong.push(`${to.name} ${side} jumps ${jump.toFixed(0)}° at ${n / STEPS}`);
        });
        last = arms;
      }
    }
    expect(wrong).toEqual([]);
  });

  it("begins and ends exactly where the movements are", () => {
    const from = ends[0].pose;
    const to = poseOf(ALL_MOTIONS[ALL_MOTIONS.length - 1], "start");
    for (const [k, pose] of [
      [1e-6, from],
      [1 - 1e-6, to],
    ] as const) {
      const joints = jointPositions(
        solvePose(blendPoses(from, to, k), REST_SKELETON),
        REST_SKELETON,
      );
      const wanted = jointPositions(solvePose(pose, REST_SKELETON), REST_SKELETON);
      for (const bone of ["hand_l", "hand_r", "lowerarm_l", "lowerarm_r"] as const)
        for (const axis of [0, 1, 2]) expect(joints[bone][axis]).toBeCloseTo(wanted[bone][axis], 3);
    }
  });
});
