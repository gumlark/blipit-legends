import { atan2 } from "../math";
import type { BatPhysics } from "../physics/batPhysics";
import { add, BAT, cross, dot, scale } from "../physics/impact";
import type { BatInterval } from "../physics/measuredSwing";
import { plate } from "../physics/pitchFlight3d";
import type { SwingBy } from "../physics/swing";

// #880 MuJoCo replay, motion-jan01-b5cba9dd4.json [0][0], high-inside control.
// SHA-256 9e8db0e52a508cce48f66426ffbd52727d72bc041984e100cc6de5819953918a.
// See scripts/physics/swing-trial/README.md (reconstructed seed 42, event 190).
// Frame time is ms relative to the scheduled target (zero = cut.at, not first touch).
// Each solver tick is 2 ms. Frame points 19 and 21 are knob and tip in 0.1 mm,
// toward pitcher / up / away. The pitch below is a separate controlled input.
// Rejected review swing, used only to exercise the collision port.
export const samples = [
  [-6, [1891, 13192, 1510], [-1522, 8847, 8099]],
  [-4, [1950, 13224, 1392], [-866, 8909, 8278]],
  [-2, [2006, 13252, 1278], [-205, 8995, 8415]],
  [0, [2060, 13277, 1165], [456, 9104, 8512]],
  [2, [2113, 13298, 1054], [1111, 9235, 8568]],
  [4, [2166, 13314, 945], [1758, 9387, 8585]],
  [6, [2220, 13325, 837], [2393, 9558, 8565]],
] as const;

// Same target, revised high-inside solver run [0][1]. The altered load and
// hand path were rejected for play. Keep the raw displacement, even at zero.
export const revised = [
  [-6, [1255, 13129, 1002], [-1733, 8605, 7678]],
  [-4, [1268, 13177, 913], [-1091, 8585, 7791]],
  [-2, [1285, 13221, 832], [-451, 8588, 7866]],
  [0, [1305, 13264, 758], [184, 8613, 7904]],
  [2, [1333, 13307, 690], [809, 8658, 7906]],
  [4, [1368, 13349, 624], [1419, 8722, 7873]],
  [6, [1410, 13393, 559], [2012, 8805, 7808]],
] as const;

type Point = readonly [number, number, number];
type Row = readonly [number, Point, Point];

// Fix the trial target [899, 9787, 7059] on the centre line at the engine
// contact plane before throwing any pitches. Never align to the arriving ball.
export function path(rows: readonly Row[], { side }: SwingBy): BatInterval[] {
  const field = ([forward, up, away]: Point) => ({
    x: ((away - 7059) * (side === "R" ? 1 : -1)) / 10000,
    y: up / 10000,
    z: -0.5 - (forward - 899) / 10000,
  });
  const poses = rows.map(([ms, knob, tip]) => {
    const axis = add(field(tip), field(knob), -1);
    const direction = scale(axis, 1 / Math.sqrt(dot(axis, axis)));
    return { offset: ms / 1000, pivot: add(field(knob), direction, BAT.pivot), direction };
  });
  return poses.slice(1).map((next, i) => {
    const start = poses[i]!;
    const duration = next.offset - start.offset;
    // Two endpoints resolve the turn of the axis but cannot measure roll about it.
    const turn = cross(start.direction, next.direction);
    const length = Math.sqrt(dot(turn, turn));
    const angle = atan2(length, dot(start.direction, next.direction));
    return {
      ...start,
      duration,
      velocity: scale(add(next.pivot, start.pivot, -1), 1 / duration),
      angularVelocity: scale(turn, angle / (length * duration)),
    };
  });
}

/** Rigidly place the same trial at the requested aim. No height or power scaling.
 * For comparing the two entry points only. This is not a fitted gameplay model. */
export const trialBat: NonNullable<BatPhysics["measuredBat"]> = (body, by, cut) => {
  const aim = plate(cut.aim, body.heightCm);
  const shift = add(aim, { x: 0, y: 0.9787, z: -0.5 }, -1);
  return path(samples, by).map((part) => ({ ...part, pivot: add(part.pivot, shift) }));
};
