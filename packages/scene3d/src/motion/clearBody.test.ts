import { expect, it, vi } from "vitest";

import * as bodyShape from "./bodyShape";
import { armShift, shiftArms } from "./clearBody";
import { sampleMotion } from "./sample";
import { armOutside } from "./testProbe";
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

it("keeps the other arm out of his chest when a raised knee lifts the glove", () => {
  const form = {
    ...{ slot: -0.127, kick: 0.652, coil: 0.592, hands: 0 },
    ...{ follow: 0.731, carries: -0.659, leg: 0 },
  };
  const build = { height: 1.036, heavy: 0, lean: 0.195, power: 0.087 };
  for (let t = 0.9; t < 1.6; t += 0.02) {
    const pose = sampleMotion("pitch_windup", t, { side: "L", style: 0.584, form });
    const moved = shiftArms(pose, armShift(pose, { build, throws: "L", glove: "field" }));
    // Nearer the spine than this a forearm is inside, not just pressed on the chest.
    for (const side of ["l", "r"] as const)
      expect(armOutside(moved, side), `${side} at ${t.toFixed(2)}`).toBeGreaterThan(0.68);
  }
});

it("places the torso and legs once while the hands move together out of the body", () => {
  const pose = pressed(sampleMotion("pitch_set", 0, { side: "R", style: 0.4 }), 0.12);
  const place = vi.spyOn(bodyShape, "placeBody");
  try {
    armShift(pose, { build: BUILD, throws: "R", glove: "field" });
    expect(place).toHaveBeenCalledTimes(1);
  } finally {
    place.mockRestore();
  }
});
