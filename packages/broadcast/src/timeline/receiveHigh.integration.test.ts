import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { gloveBend } from "@blipit/scene3d/motion/reach";
import { clamp, DEG, dot, length, normalize, sub } from "@blipit/scene3d/motion/vec";
import { handPoint, sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { openTo } from "./openGloves";

/** Metres and seconds in the fielder's frame. A bobbled fly and a throw wide of first. */
const touch = 0.6;
const free = touch + 0.075;
const angle = (a: Vec3, b: Vec3) => Math.acos(clamp(dot(normalize(a), normalize(b)), -1, 1)) / DEG;

const receive = (throws: "L" | "R", role: "CF" | "1B"): ActorTrack => {
  const fly = role === "CF";
  const side = throws === "R" ? 1 : -1;
  const height = fly ? 1.454 : 1.438;
  const track: ActorTrack = {
    role,
    team: 0,
    playerId: null,
    throws,
    physique: { height: 1, power: 0, heavy: 0, lean: 0 },
    equipment: { head: "cap", glove: "field" },
    visible: [0, 1.6],
    path: [
      { t: 0, at: [0, -40], yaw: 0 },
      { t: 1.6, at: [0, -40], yaw: 0 },
    ],
    segments: [
      {
        t0: 0,
        t1: fly ? 0.66 : 1.6,
        motion: "field_catch_chest",
        offset: 0,
        params: { side: throws, height },
      },
    ],
    reaches: [
      {
        t: touch,
        hand: "glove",
        target: fly ? [-0.021 * side, height, -39.363] : [0.911 * side, height, -40.214],
        ease: 0.25,
      },
    ],
  };
  if (fly) {
    track.segments.push({
      t0: 0.66,
      t1: 1.6,
      motion: "field_ground",
      offset: 0,
      params: { side: throws },
    });
    track.reaches.push({
      t: free,
      hand: "glove",
      target: [0.014 * side, 1.37, -39.407],
      ease: 0.25,
    });
  } else {
    // Recoil measured in the player's frame just after this throw hit his glove.
    track.knocks = [{ t: touch, speed: [0.163 * side, -0.115, -1.933], until: 1.6 }];
    track.reaches[0].opens = { elbow: 0.14 * side, turn: 0.646 * side, bend: -0.209 };
  }
  return track;
};

const palm = (actor: ActorTrack, t: number) => {
  const { pose } = sampleActor(actor, t);
  return actor.throws === "R" ? pose.palmL : pose.palmR;
};

const checkArm = (actor: ActorTrack) => {
  const frames = Array.from(
    { length: 121 },
    (_, i) => sampleActor(actor, touch + (i - 60) / 240).pose,
  );
  const [face, fingers] =
    actor.throws === "R" ? (["palmL", "handDirL"] as const) : (["palmR", "handDirR"] as const);
  for (const [i, pose] of frames.entries()) {
    expect(gloveBend(pose, actor.throws) / DEG, `bend at frame ${i}`).toBeLessThan(65);
    if (i >= 4)
      for (const key of [face, fingers]) {
        expect(angle(frames[i - 4][key], pose[key]), `${key} at frame ${i}`).toBeLessThan(45);
      }
  }
};

it.each(["R", "L"] as const)(
  "keeps the pocket on a fly as it comes loose, throwing %s",
  (throws) => {
    const actor = receive(throws, "CF");
    const side = throws === "R" ? 1 : -1;
    const toward: Vec3 = [-0.08 * side, 0.834, 0.546];
    const after: Vec3 = [0.095 * side, 0.192, 0.977];
    openTo(new Map([["CF", { track: actor }]]), [
      { by: "CF", t: touch, until: free, toward, after },
    ]);
    for (const [i, r] of actor.reaches.entries()) {
      expect(length(sub(handPoint(actor, r.t, "glove"), r.target!))).toBeLessThan(0.001);
      expect(angle(palm(actor, r.t), i === 0 ? toward : after)).toBeLessThan(15);
    }
    checkArm(actor);
  },
);

it.each(["R", "L"] as const)(
  "keeps room for the elbow as a wide catch comes back in, throwing %s",
  (throws) => {
    const actor = receive(throws, "1B");
    const still = { ...actor, knocks: undefined };
    const recoil = (t: number) => sub(handPoint(actor, t, "glove"), handPoint(still, t, "glove"));
    expect(length(recoil(touch))).toBeLessThan(0.001);
    expect(recoil(touch + 0.09)[2]).toBeLessThan(-0.04);
    expect(length(recoil(touch + 0.7))).toBeLessThan(0.003);
    checkArm(actor);
  },
);
