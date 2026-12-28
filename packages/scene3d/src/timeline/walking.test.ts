import { describe, expect, it } from "vitest";

import { distance, type GroundPoint, HOME, RUBBER, yawToward } from "../field/geometry";
import { groundHeight } from "../field/ground";
import { jointsOf, turnSeconds } from "../motion";
import { REFERENCE_HEIGHT } from "../motion/physique";
import { solePoint } from "../motion/reach";
import { bodyAt, sampleActor, toWorld } from "./sampling";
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

// Seed 42, play 8. On the upslope the ankle-led turn buried the right sole
// before it finished swinging round. Mirror the approach for a left-hander.
describe.each(["R", "L"] as const)("%s-handed return catch", (side) => {
  it.each([160, 185, 215])("keeps both cleats on the slope through the turn (%i cm)", (cm) => {
    const at: GroundPoint = [side === "R" ? -0.852 : 0.852, -16.744];
    const yaw = yawToward(at, HOME);
    const heading = yawToward(at, RUBBER);
    const start = 0.275;
    const end = start + turnSeconds(heading - yaw);
    const actor: ActorTrack = {
      role: "P",
      team: 1,
      playerId: null,
      throws: side,
      physique: { height: cm / REFERENCE_HEIGHT, power: 0, heavy: 0, lean: 0 },
      reaches: [],
      equipment: { head: "cap", glove: "field" },
      visible: [0, end + 2],
      path: [
        { t: 0, at, yaw },
        { t: start, at, yaw },
        { t: end, at, yaw: heading },
        { t: end + 2, at: RUBBER, yaw: heading },
      ],
      segments: [
        { t0: 0, t1: end, motion: "field_catch_chest", offset: 0.8, params: { side } },
        { t0: end, t1: end + 2, motion: "walk", offset: 0, params: { side } },
      ],
    };
    let worst = 0;
    const plants = { l: 0, r: 0 };
    for (let frame = Math.ceil(start * 60); frame / 60 < end; frame++) {
      const t = frame / 60;
      const { pose, root, scale } = sampleActor(actor, t);
      const joints = jointsOf(pose);
      const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
      const level = bodyAt(actor, t);
      for (const foot of ["l", "r"] as const) {
        // Compare the solved shoe's clearance with the authored lift. This
        // catches a planted target beyond the leg's reach as well as a buried shoe.
        const lift = solePoint(level, foot)[1] * scale;
        const [x, y, z] = toWorld(root, scale, solePoint(feet, foot));
        if (Math.abs(lift) < 0.001) plants[foot]++;
        worst = Math.max(worst, Math.abs(y - groundHeight(x, z) - lift));
      }
    }
    expect(Math.min(plants.l, plants.r)).toBeGreaterThan(10);
    expect(worst).toBeLessThan(0.001);
  });
});
