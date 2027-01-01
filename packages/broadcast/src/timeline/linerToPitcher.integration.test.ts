import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { FOREARM, UPPER_ARM } from "@blipit/scene3d/motion/arms";
import { shoulderOf } from "@blipit/scene3d/motion/frame";
import { REST_SKELETON } from "@blipit/scene3d/motion/skeleton";
import { solveJoint, solveTorso } from "@blipit/scene3d/motion/solver";
import {
  add,
  DEG,
  dot,
  fromYawPitchRoll,
  length,
  multiply,
  normalize,
  rotate,
  sub,
} from "@blipit/scene3d/motion/vec";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  handPoint,
  handPoints,
  sampleActor,
  sampleBall,
  toLocal,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { knockBack } from "./knockBack";
import { faceFor } from "./moods";
import type { PlayScript } from "./playScript";

/** Second base lies this way from the mound. */
const back = (from: Vec3, to: Vec3): number => from[2] - to[2];

describe("a line drive right back at the pitcher", () => {
  let script: PlayScript;
  let pitcher: ActorTrack;
  let caught: number;
  let release: number;
  let hit: number;
  beforeAll(async () => {
    const [event] = await recordedGame(1018, 278);
    script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement,
    });
    pitcher = script.actors.find(({ role }) => role === "P")!;
    hit = contactOf(script)!;
    caught = script.ball.find((s) => s.kind === "held" && s.t0 > hit)!.t0;
    release = script.ball.find((s) => s.kind === "flight")!.t0;
  });

  it("comes while he is still falling off the mound, with one foot in the air", () => {
    const seen = pitcher.segments.filter(({ t0, t1 }) => t1 > release && t0 <= caught);
    expect(seen.map(({ motion }) => motion)).toEqual(["pitch_windup", "field_stab"]);
    const lifted = (t: number) => sampleActor(pitcher, t).pose.footR[1];
    expect(lifted(hit)).toBeGreaterThan(0.05);
  });

  it("is taken low, pushes him lower still, and lets him up again", () => {
    const hips = (t: number) => sampleActor(pitcher, t).pose.pelvis[1];
    expect(hips(caught)).toBeLessThan(0.85);
    expect(hips(caught + 0.1)).toBeLessThan(hips(caught) - 0.02);
    expect(hips(caught + 1.3)).toBeGreaterThan(0.93);
  });

  it("has him look into the glove until he believes it", () => {
    for (let t = caught + 0.3; t < caught + 1; t += 0.1) {
      const { pose, root, scale } = sampleActor(pitcher, t);
      const { chest, chestOrigin } = solveTorso(pose, REST_SKELETON);
      const eyes = add(chestOrigin, rotate(chest, [0, 0.3, 0.08]));
      const ball = toLocal(root, scale, sampleBall(script, t)!);
      const ahead = rotate(multiply(chest, fromYawPitchRoll(pose.headRot)), [0, 0, 1]);
      const off = Math.acos(dot(ahead, normalize(sub(ball, eyes)))) / DEG;
      // The eyes do the rest.
      expect(off).toBeLessThan(35);
    }
    expect(
      faceFor(script, pitcher, caught + 0.5, { ball: [0, 1, 0], earlier: null }).lookAt,
    ).toEqual([0, 1, 0]);
  });

  it("shows in his face: a fright as it comes, and a deep breath when he has it", () => {
    const mood = (t: number) =>
      faceFor(script, pitcher, t, { ball: sampleBall(script, t), earlier: null }).mood;
    expect(mood(hit)).toBe("focused");
    expect(mood(caught - 0.05)).toBe("hurt");
    expect(mood(caught + 1)).toBe("tired");
  });

  it("goes into the glove alone, with the bare hand out of the way", () => {
    const { glove, throwing } = handPoints(pitcher, caught);
    expect(length(sub(sampleBall(script, caught - 1e-4)!, glove))).toBeLessThan(0.03);
    expect(length(sub(glove, throwing))).toBeGreaterThan(0.3);
  });

  it("is taken with the forearm across the body and the wrist no more bent than at any catch", () => {
    const wristAt = (t: number) => {
      const { pose } = sampleActor(pitcher, t);
      const shoulder = shoulderOf(solveTorso(pose, REST_SKELETON), "l", pose.handL);
      const { joint } = solveJoint(shoulder, pose.handL, pose.elbowL, UPPER_ARM, FOREARM);
      const forearm = normalize(sub(pose.handL, joint));
      expect(dot(forearm, normalize(pose.handDirL))).toBeGreaterThan(Math.cos(52 * DEG));
      return { joint, pose };
    };
    // Around the catch, closely.
    for (let t = caught - 0.3; t < caught + 0.3; t += 0.02) wristAt(t);
    for (let t = caught - 0.05; t < caught + 0.8; t += 0.05) {
      const { joint, pose } = wristAt(t);
      // Never folded in front of the chest: the elbow stays on the glove's side of the wrist.
      if (t < caught + 0.2) expect(joint[0]).toBeGreaterThan(pose.handL[0] + 0.03);
    }
  });

  it("drives the glove back with the ball in it, and turns him with the arm", () => {
    const unmoved = { ...pitcher, knocks: undefined };
    const [at, freely] = [pitcher, unmoved].map((one) => handPoint(one, caught + 0.09, "glove"));
    expect(back(freely, at)).toBeGreaterThan(0.04);
    expect(back(freely, at)).toBeLessThan(0.1);
    expect(length(sub(sampleBall(script, caught + 0.09)!, at))).toBeLessThan(0.02);
    expect(
      back(handPoint(pitcher, caught, "glove"), handPoint(pitcher, caught + 0.2, "glove")),
    ).toBeGreaterThan(0.2);
    const turned = (t: number) => {
      const { pelvisRot, chestRot } = sampleActor(pitcher, t).pose;
      return pelvisRot[0] + chestRot[0];
    };
    expect(turned(caught + 0.15) - turned(caught)).toBeGreaterThan(0.3);
  });

  it("leaves the glove no sudden start from the catch on", () => {
    const step = 0.01;
    for (let t = caught; t < caught + 1.5; t += step) {
      const [from, to] = [t, t + step].map((when) => handPoint(pitcher, when, "glove"));
      expect(length(sub(to, from)) / step).toBeLessThan(5);
    }
  });

  it("isn't seen in the arm when the ball comes softly, or in a catcher's mitt", () => {
    const comes = (speed: number): BallSegment[] => [
      { kind: "flight", t0: 0, t1: 1, from: [0, 1, 0], to: [0, 1, speed], accel: [0, 0, 0] },
      { kind: "held", t0: 1, t1: 2, by: "1B", hand: "glove" },
    ];
    const knocksOf = (ball: BallSegment[], role: "1B" | "C") => {
      const track: ActorTrack = { ...pitcher, knocks: undefined };
      knockBack(
        new Map([[role, { track }]]),
        ball.map((s) => (s.kind === "held" ? { ...s, by: role } : s)),
      );
      return track.knocks;
    };
    expect(knocksOf(comes(15), "1B")).toBeUndefined();
    expect(knocksOf(comes(38), "C")).toBeUndefined();
    expect(knocksOf(comes(38), "1B")![0].speed[2]).toBeCloseTo(1.84, 1);
  });
});
