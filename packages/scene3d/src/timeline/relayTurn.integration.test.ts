import { expect, it } from "vitest";

import { DEG, dot } from "../motion/vec";
import { sampleActor } from "./sampling";
import type { ActorTrack } from "./types";

// A relay man catches a high ball facing the outfield and turns almost halfway round.
it.each(["R", "L"] as const)(
  "keeps the hips and glove turning together through a relay (%s)",
  (side) => {
    const sign = side === "R" ? 1 : -1;
    const params = { side, style: 0.575 };
    const at = [9.62, -70.56] as const;
    const track: ActorTrack = {
      role: "2B",
      team: 0,
      playerId: null,
      physique: { height: 0.978, power: 0, heavy: 0, lean: 0 },
      throws: side,
      reaches: [],
      equipment: { head: "cap", glove: "field" },
      visible: [0, 2],
      path: [
        { t: 0, at, yaw: 2.716 * sign },
        { t: 0.6, at, yaw: 2.716 * sign },
        { t: 0.9, at, yaw: -0.283 * sign },
        { t: 2, at, yaw: -0.283 * sign },
      ],
      segments: [
        { t0: 0, t1: 0.65, motion: "field_catch_high", offset: 0, params },
        { t0: 0.65, t1: 2, motion: "field_throw", offset: 0, params },
      ],
    };
    const glove = side === "R" ? "handDirL" : "handDirR";
    const sample = (t: number) => {
      const { root, pose } = sampleActor(track, t);
      return { facing: root.yaw + pose.pelvisRot[0], dir: pose[glove] };
    };
    let previous = sample(0.6);
    let hips = 0,
      hand = 0;
    for (let frame = 1; frame <= 33; frame++) {
      const now = sample(0.6 + frame / 60);
      const turn = now.facing - previous.facing;
      hips = Math.max(hips, Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / DEG);
      hand = Math.max(hand, Math.acos(Math.min(1, dot(previous.dir, now.dir))) / DEG);
      previous = now;
    }
    expect(hips).toBeLessThan(15);
    expect(hand).toBeLessThan(45);
  },
);
