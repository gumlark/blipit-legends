import { describe, expect, it } from "vitest";

import { sampleActor, toWorld } from "../timeline/sampling";
import type { ActorTrack } from "../timeline/types";
import { jointsOf } from "./index";
import { distance } from "./testProbe";

// A shortstop charging a ground ball, based on game 5, pitch 49. Accelerate
// for 350 ms, run 300 ms, then brake for the scoop. Mirror both the turn
// and the glove so either cleat has to hold while the other crosses over.
const charge = (side: "L" | "R", turn: number): ActorTrack => {
  const sign = side === "L" ? 1 : -1;
  const params = { side, style: 0.475 };
  const heading = -sign * 0.14;
  const path = Array.from({ length: 26 }, (_, i) => {
    const t = i / 25;
    const along = t < 0.35 ? 10 * t ** 2 : t < 0.65 ? 7 * (t - 0.175) : 4.55 - 10 * (1 - t) ** 2;
    const yaw = heading + sign * turn * Math.max(0, Math.abs(t - 0.5) - 0.05);
    const at = [Math.sin(heading) * along, 40 + Math.cos(heading) * along] as const;
    return { t: 1 + t, at, yaw };
  });
  return {
    role: "SS",
    team: 0,
    playerId: null,
    throws: side,
    physique: { height: 1.013, heavy: 0, lean: 0.216, power: 0.084 },
    equipment: { head: "cap", glove: "field" },
    visible: [0, 3],
    path: [{ ...path[0], t: 0 }, ...path],
    segments: [
      { motion: "field_ready", offset: 0, t0: 0, t1: 1, params },
      { motion: "run", offset: 0, t0: 1, t1: 2, params },
      { motion: "field_ground", offset: 0, t0: 2, t1: 3, params },
    ],
    reaches: [],
  };
};

describe.each(["L", "R"] as const)("the first two steps of a %s-handed shortstop", (side) => {
  it.each([0.86, 1.72])(
    "plants and drives out of a turn of %s rad/s without a second dip",
    (turn) => {
      const actor = charge(side, turn);
      const rows = Array.from({ length: 73 }, (_, i) => {
        const { pose, root, scale } = sampleActor(actor, 1 + i / 120);
        const joints = jointsOf(pose);
        return {
          plant: toWorld(root, scale, side === "L" ? joints.ball_r : joints.ball_l),
          other: toWorld(root, scale, side === "L" ? joints.ball_l : joints.ball_r),
          height: scale * joints.pelvis[1],
        };
      });

      for (const { plant } of rows.slice(0, 22))
        expect(distance(plant, rows[0].plant)).toBeLessThan(0.005);
      for (const { plant, other } of rows) expect(distance(plant, other)).toBeGreaterThan(0.2);
      // A delayed push-off used to force a 16 cm hip correction, followed by
      // a 3.6 m/s rebound and a sprinting cleat trying to catch up with the body.
      expect(Math.min(...rows.slice(22).map((r) => r.height))).toBeGreaterThan(0.84);
      const speeds = rows.slice(1).map((r, i) => (r.height - rows[i].height) * 120);
      expect(Math.max(...speeds.map(Math.abs))).toBeLessThan(3.1);
      for (let i = 1; i < speeds.length; i++) {
        expect(Math.abs(speeds[i] - speeds[i - 1])).toBeLessThan(1.6);
      }
      expect(
        Math.max(...rows.slice(1).map((r, i) => distance(r.plant, rows[i].plant) * 120)),
      ).toBeLessThan(18.5);
    },
  );
});
