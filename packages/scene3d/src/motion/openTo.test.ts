import { expect, it } from "vitest";

import { FOREARM, UPPER_ARM } from "./arms";
import { shoulderOf } from "./frame";
import { ballPoint, easeGlove, openBy, openingTo } from "./reach";
import { sampleMotion } from "./sample";
import { REST_SKELETON } from "./skeleton";
import { solveJoint, solveTorso } from "./solver";
import type { BodyPose, MotionName } from "./types";
import { DEG, dot, normalize, sub } from "./vec";

const CATCHES: [MotionName, number][] = [
  ["field_catch_chest", 0.5],
  ["field_catch_high", 0.5],
  ["field_backhand", 0.5],
  ["field_ground", 0.5],
  ["field_dive", 0.46],
];
const cases = CATCHES.flatMap(([motion, t]) =>
  (["L", "R"] as const).map((throws) => ({ motion, t, throws })),
);
const palmOf = (pose: BodyPose, throws: "L" | "R") => (throws === "R" ? pose.palmL : pose.palmR);
const off = (pose: BodyPose, throws: "L" | "R", from: readonly [number, number, number]) =>
  Math.acos(dot(palmOf(pose, throws), normalize(from))) / DEG;
/** Elbow of the gloved arm, and degrees that the glove is bent off its forearm. */
const armOf = (pose: BodyPose, throws: "L" | "R") => {
  const [side, wrist, pole, dir] =
    throws === "R"
      ? (["l", pose.handL, pose.elbowL, pose.handDirL] as const)
      : (["r", pose.handR, pose.elbowR, pose.handDirR] as const);
  const shoulder = shoulderOf(solveTorso(pose, REST_SKELETON), side, wrist);
  const { joint } = solveJoint(shoulder, wrist, pole, UPPER_ARM, FOREARM);
  return { joint, bent: Math.acos(dot(normalize(sub(wrist, joint)), normalize(dir))) / DEG };
};

it.each(cases)(
  "turns the pocket to a ball from the front and leaves the ball where it is ($motion, $throws)",
  ({ motion, t, throws }) => {
    const pose = sampleMotion(motion, t, { side: throws, style: 0.3 });
    for (const from of [
      [0, 0.1, 1],
      [0.3, 0.2, 1],
      [-0.3, 0, 1],
    ] as const) {
      const by = openingTo(pose, [...from], throws);
      const open = openBy(pose, by, 1, throws);
      expect(off(open, throws, from)).toBeLessThan(
        motion === "field_dive" || motion === "field_catch_chest" ? 60 : 40,
      );
      const [before, after] = [pose, open].map((one) => ballPoint(one, "glove", throws));
      before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 5));
    }
  },
);

it("raises the elbow for a backhand", () => {
  const pose = sampleMotion("field_backhand", 0.5, { side: "R", style: 0.3 });
  const open = openBy(pose, openingTo(pose, [0, 0, 1]), 1);
  expect(armOf(open, "R").joint[1]).toBeGreaterThan(armOf(pose, "R").joint[1]);
});

it.each(["field_catch_chest", "field_catch_high"] as const)(
  "turns elbow and forearm to the ball rather than fold the wrist back (%s)",
  (motion) => {
    const pose = sampleMotion(motion, 0.5, { side: "R", style: 0.3 });
    expect(armOf(openBy(pose, openingTo(pose, [0, 0.1, 1]), 1), "R").bent).toBeLessThan(45);
  },
);

it.each(["L", "R"] as const)("straightens a wrist that is folded back (throws %s)", (throws) => {
  const pose = sampleMotion("field_catch_high", 0.5, { side: throws, style: 0.3 });
  const folded = openBy(pose, { elbow: 0, turn: 0, bend: -80 * DEG }, 1, throws);
  expect(armOf(folded, throws).bent).toBeGreaterThan(60);
  const [half, eased] = [0.5, 1].map((weight) => easeGlove(folded, weight, throws));
  expect(armOf(eased, throws).bent).toBeLessThan(51);
  expect(armOf(half, throws).bent).toBeLessThan(armOf(folded, throws).bent);
  const [before, after] = [folded, eased].map((one) => ballPoint(one, "glove", throws));
  before.forEach((v, i) => expect(after[i]).toBeCloseTo(v, 5));
  expect(easeGlove(eased, 0, throws)).toBe(eased);
  expect(easeGlove(pose, 1, throws)).toBe(pose);
});

it("does nothing without weight, or to a pocket that looks at the ball already", () => {
  const pose = sampleMotion("field_catch_high", 0.5, { side: "R", style: 0.3 });
  expect(openBy(pose, { elbow: 1, turn: 1, bend: 1 }, 0)).toBe(pose);
  expect(openBy(pose, openingTo(pose, pose.palmL), 1)).toBe(pose);
});
