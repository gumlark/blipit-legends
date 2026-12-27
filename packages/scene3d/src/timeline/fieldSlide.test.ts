import { describe, expect, it } from "vitest";

import { ballPoint, jointsOf, sampleMotion } from "../motion";
import { BALL_HEIGHT } from "../motion/skeleton";
import { distance } from "../motion/testProbe";
import { sampleActor } from "./sampling";
import type { ActorTrack } from "./types";

const skid = (side: "L" | "R"): ActorTrack => ({
  role: "SS",
  team: 0,
  playerId: null,
  physique: { height: 1, power: 0, heavy: 0, lean: 0 },
  throws: side,
  reaches: [],
  equipment: { head: "cap", glove: "field" },
  visible: [0, 3.44],
  path: [
    { t: 0, at: [0, 34], yaw: 0 },
    { t: 1, at: [0, 41], yaw: 0 },
    { t: 3.44, at: [0, 41], yaw: 0 },
  ],
  segments: [
    { t0: 0, t1: 1, motion: "run", offset: 0, params: { side } },
    { t0: 1, t1: 3.44, motion: "field_slide", offset: 0, params: { side } },
  ],
});

const jointsAt = (track: ActorTrack, t: number) => jointsOf(sampleActor(track, t).pose);

describe.each(["R", "L"] as const)("%s-handed sliding stop", (side) => {
  const track = skid(side);

  it.each(["walk", "run"] as const)("folds the trailing leg after a %s", (approach) => {
    const incoming = skid(side);
    incoming.segments[0].motion = approach;
    if (approach === "walk") incoming.path[0].at = [0, 39.5];
    // The standalone clip has no transition planner. Check the actual run into it.
    const spread = Array.from({ length: 49 }, (_, i) => {
      const joints = jointsAt(incoming, 1 + i / 120);
      return distance(joints.foot_l, joints.foot_r);
    });
    expect(Math.max(...spread)).toBeLessThan(1.3);
    expect(spread[36]).toBeLessThan(1);
  });

  it.each([0.04, 1.17])("goes straight to the glove touch at %s m without pumping", (height) => {
    const sign = side === "R" ? 1 : -1;
    const actor: ActorTrack = {
      ...track,
      reaches: [{ hand: "glove", target: [sign * 0.482, height, 44.132], t: 1.62, ease: 0.25 }],
    };
    const glove = (t: number) => {
      const { pose } = sampleActor(actor, t);
      const joints = jointsOf(pose);
      return ballPoint({ ...pose, handL: joints.hand_l, handR: joints.hand_r }, "glove", side)[1];
    };
    // Carry it low through the skid, then make a single reach to the ball.
    const approach = Array.from({ length: 21 }, (_, i) => glove(1.2 + i / 120));
    expect(Math.max(...approach)).toBeLessThan(0.8);
    const reach = Array.from({ length: 25 }, (_, i) => glove(1.42 + i / 120));
    const direction = height > 0.8 ? 1 : -1;
    for (let i = 1; i < reach.length; i++) {
      expect(direction * (reach[i] - reach[i - 1])).toBeGreaterThan(-0.005);
    }
    expect(glove(1.62)).toBeCloseTo(height, 2);
  });

  it("plants a cleat on the dirt before lifting the hips and through the rise", () => {
    for (let i = 0; i <= 120; i++) {
      const joints = jointsAt(track, 2.35 + i / 120);
      expect(Math.min(joints.ball_l[1], joints.ball_r[1])).toBeLessThan(BALL_HEIGHT + 0.02);
    }
  });

  it.each(["field_slide", "field_dive"] as const)("throws from one knee after a %s", (motion) => {
    // The throw cuts the skid short and takes over its displacement.
    const cut = motion === "field_slide" ? 0.84 : 0.66;
    const release = cut + 0.6;
    const sign = side === "R" ? 1 : -1;
    const params = { side, target: [-sign * 1.48, 0.29, 0.23] as const };
    const [x, , z] = sampleMotion(motion, cut, params).pelvis;
    const throwing: ActorTrack = {
      ...track,
      path: [
        { t: 0, at: [0, 40], yaw: 0 },
        { t: cut, at: [0, 40], yaw: 0 },
        { t: cut, at: [x, 40 + z], yaw: 0 },
        { t: release, at: [x, 40 + z], yaw: sign * 1.4 },
      ],
      segments: [
        { t0: 0, t1: cut, motion, offset: 0, params },
        { t0: cut, t1: cut + 0.05, motion: "stand", offset: 0, params: { side } },
        { t0: cut + 0.05, t1: release + 1, motion: "field_throw", offset: 0, params: { side } },
      ],
      kneeThrows: [release],
    };
    for (let i = 0; i <= 96; i++) {
      const joints = jointsAt(throwing, cut + i / 120);
      expect(Math.min(joints.calf_l[1], joints.calf_r[1])).toBeGreaterThan(-0.03);
      if (i >= 36) {
        const knee = side === "R" ? joints.calf_r : joints.calf_l;
        expect(knee[1]).toBeGreaterThan(0.07);
        expect(knee[1]).toBeLessThan(0.13);
        for (const toe of [joints.ball_l, joints.ball_r]) {
          expect(Math.abs(toe[1] - BALL_HEIGHT)).toBeLessThan(0.01);
        }
      }
    }
  });
});
