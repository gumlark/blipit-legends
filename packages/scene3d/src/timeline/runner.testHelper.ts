import type { GroundPoint } from "../field/geometry";
import type { ActorTrack } from "./types";

/** From rest to 8 m/s in two seconds, a second of that, and to a stop in 1.5 seconds. */
const speedAt = (t: number): number => Math.max(0, Math.min(4 * t, 8, 8 - (t - 3) * (8 / 1.5)));

/** Somebody who starts, runs and stops on a straight way. */
export const runner = (from: GroundPoint): ActorTrack => {
  const path = [{ t: 0, at: from, yaw: 0 }];
  for (let t = 0.02; t < 4.7; t += 0.02) {
    const last = path[path.length - 1].at;
    path.push({ t, at: [last[0], last[1] + speedAt(t - 0.01) * 0.02], yaw: 0 });
  }
  return {
    role: "CF",
    team: 0,
    playerId: "x",
    physique: { height: 1, heavy: 0, lean: 0, power: 0 },
    throws: "R",
    path,
    segments: [{ motion: "run", t0: 0, t1: 4.5, offset: 0, params: { side: "R" } }],
    reaches: [],
    equipment: { glove: "field", head: "cap" },
    visible: [0, 10],
  };
};
