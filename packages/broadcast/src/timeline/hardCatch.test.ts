import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { FOREARM, UPPER_ARM } from "@blipit/scene3d/motion/arms";
import { shoulderOf } from "@blipit/scene3d/motion/frame";
import { REST_SKELETON } from "@blipit/scene3d/motion/skeleton";
import { solveJoint, solveTorso } from "@blipit/scene3d/motion/solver";
import { DEG, dot, length, normalize, sub } from "@blipit/scene3d/motion/vec";
import { handPoint, sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { knockBack } from "./knockBack";
import type { PlayScript } from "./playScript";

/** Second base lies this way from the mound. */
const back = (from: Vec3, to: Vec3): number => from[2] - to[2];

describe("a ball of 97 miles an hour into a glove", () => {
  let script: PlayScript;
  let pitcher: ActorTrack;
  let caught: number;
  beforeAll(async () => {
    const [event] = await recordedGame(1018, 278);
    script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement,
    });
    pitcher = script.actors.find(({ role }) => role === "P")!;
    caught = pitcher.knocks![0].t;
  });

  it("folds no wrist farther back than one goes, before or after", () => {
    for (let t = caught - 0.3; t < caught + 0.3; t += 0.02) {
      const { pose } = sampleActor(pitcher, t);
      const shoulder = shoulderOf(solveTorso(pose, REST_SKELETON), "l", pose.handL);
      const { joint } = solveJoint(shoulder, pose.handL, pose.elbowL, UPPER_ARM, FOREARM);
      const forearm = normalize(sub(pose.handL, joint));
      expect(dot(forearm, normalize(pose.handDirL))).toBeGreaterThan(Math.cos(52 * DEG));
    }
  });

  it("drives the glove back with the ball in it", () => {
    const unmoved = { ...pitcher, knocks: undefined };
    const [at, freely] = [pitcher, unmoved].map((one) => handPoint(one, caught + 0.09, "glove"));
    expect(back(freely, at)).toBeGreaterThan(0.04);
    expect(back(freely, at)).toBeLessThan(0.1);
    expect(length(sub(sampleBall(script, caught + 0.09)!, at))).toBeLessThan(0.02);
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
