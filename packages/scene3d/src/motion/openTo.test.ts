import { expect, it } from "vitest";

import { FOREARM, UPPER_ARM } from "./arms";
import { shoulderOf } from "./frame";
import { ballPoint, openBy, openingTo } from "./reach";
import { sampleMotion } from "./sample";
import { REST_SKELETON } from "./skeleton";
import { solveJoint, solveTorso } from "./solver";
import type { BodyPose, MotionName } from "./types";
import { DEG, dot, normalize } from "./vec";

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
  const height = (one: BodyPose): number => {
    const shoulder = shoulderOf(solveTorso(one, REST_SKELETON), "l", one.handL);
    return solveJoint(shoulder, one.handL, one.elbowL, UPPER_ARM, FOREARM).joint[1];
  };
  expect(height(open)).toBeGreaterThan(height(pose));
});

it("does nothing without weight, or to a pocket that looks at the ball already", () => {
  const pose = sampleMotion("field_catch_high", 0.5, { side: "R", style: 0.3 });
  expect(openBy(pose, { elbow: 1, turn: 1, bend: 1 }, 0)).toBe(pose);
  expect(openBy(pose, openingTo(pose, pose.palmL), 1)).toBe(pose);
});
