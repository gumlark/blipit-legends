import { describe, expect, it } from "vitest";

import { distance, type GroundPoint } from "../field/geometry";
import { groundHeight } from "../field/ground";
import { jointsOf } from "../motion";
import { solePoint } from "../motion/reach";
import { sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

/** Almost half a circle, easing in and out, turning both ways at different heights. */
const bend = (motion: "walk" | "walk_greet" | "bat_walk", side: "L" | "R"): ActorTrack => {
  const sign = side === "L" ? -1 : 1;
  const radius = 1.7 * sign;
  return {
    role: "batter",
    team: 0,
    playerId: null,
    physique: { height: 1 + sign * 0.04, power: 0, heavy: 0, lean: 0 },
    throws: side,
    reaches: [],
    equipment: { head: "helmet", glove: "none", batUntil: motion === "bat_walk" ? 4 : undefined },
    visible: [0, 4],
    path: Array.from({ length: 121 }, (_, i) => {
      const u = i / 120;
      const yaw = sign * 2.8 * u * u * (3 - 2 * u);
      return { t: i / 30, yaw, at: [radius * (1 - Math.cos(yaw)), 10 + radius * Math.sin(yaw)] };
    }),
    segments: [{ t0: 0, t1: 4, motion, offset: 0, params: { side } }],
  };
};

describe.each(["R", "L"] as const)("%s-handed turns", (side) => {
  it.each(["walk", "bat_walk", "walk_greet"] as const)("anchors both soles during %s", (motion) => {
    const actor = bend(motion, side);
    const planted: Partial<Record<"l" | "r", GroundPoint>> = {};
    const plants = { l: 0, r: 0 };
    let drift = 0;
    let airborne = 0;
    for (let frame = 0; frame <= 240; frame++) {
      const { pose, root, scale } = sampleActor(actor, frame / 60);
      const joints = jointsOf(pose);
      const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
      let support = Infinity;
      for (const foot of ["l", "r"] as const) {
        const [x, y, z] = toWorld(root, scale, solePoint(feet, foot));
        const pitch = (foot === "l" ? pose.footRotL : pose.footRotR)[1];
        const high = y - groundHeight(x, z);
        // A raised toe still has its heel on the dirt.
        support = Math.min(support, high + 0.13 * scale * Math.sin(Math.min(0, pitch)));
        if (Math.abs(high) < 0.005 && Math.abs(pitch) < 0.21) {
          if (!planted[foot]) plants[foot]++;
          planted[foot] ??= [x, z];
          drift = Math.max(drift, distance(planted[foot], [x, z]));
        } else planted[foot] = undefined;
      }
      airborne = Math.max(airborne, support);
    }
    expect(Math.min(plants.l, plants.r)).toBeGreaterThanOrEqual(3);
    expect(drift).toBeLessThan(0.01);
    expect(airborne).toBeLessThan(0.03);
  });
});
