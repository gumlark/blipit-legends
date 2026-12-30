import { expect, it } from "vitest";

import { armShift, shiftArms } from "./clearBody";
import { sampleMotion } from "./sample";
import type { BodyPose } from "./types";
import { length, sub } from "./vec";

const BUILD = { height: 1, heavy: 0.6, lean: 0, power: 0.5 };

/** Both hands drawn back toward the body, the way they are to each other. */
const pressed = (pose: BodyPose, by: number): BodyPose => ({
  ...pose,
  handL: [pose.handL[0], pose.handL[1], pose.handL[2] - by],
  handR: [pose.handR[0], pose.handR[1], pose.handR[2] - by],
});

it("keeps a hand where it is in the glove when the body pushes the arms away", () => {
  const set = sampleMotion("pitch_set", 0, { side: "R", style: 0.4 });
  const pose = pressed(set, 0.12);
  const moved = shiftArms(pose, armShift(pose, { build: BUILD, throws: "R", glove: "field" }));
  expect(length(sub(moved.handL, pose.handL))).toBeGreaterThan(0.01);
  const apart = sub(moved.handR, moved.handL);
  expect(length(sub(apart, sub(pose.handR, pose.handL)))).toBeLessThan(1e-6);
});
