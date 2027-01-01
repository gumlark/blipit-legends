import { strike } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, expect, it } from "vitest";

import { atan2 } from "../math";
import { add, BAT, cross, dot, RADIUS, scale } from "./impact";
import { type BatInterval, measuredSwing } from "./measuredSwing";
import type { SwingBy } from "./swing";

let physics: Parameters<typeof measuredSwing>[6];
beforeAll(async () => {
  const [solver] = await Promise.all([loadPhysics(), R.init()]);
  physics = {
    sweepSphereCapsule: (query) => solver.sweepSphereCapsule(query),
    strike: (ball, met, bat) => strike(R, ball, met, bat),
  };
});

// #880 MuJoCo replay, motion-jan01-b5cba9dd4.json [0][0], high-inside control.
// SHA-256 9e8db0e52a508cce48f66426ffbd52727d72bc041984e100cc6de5819953918a.
// See scripts/physics/swing-trial/README.md (reconstructed seed 42, event 190).
// Frame time is ms relative to the scheduled target (zero = cut.at, not first touch).
// Each solver tick is 2 ms. Frame points 19 and 21 are knob and tip in 0.1 mm,
// toward pitcher / up / away. The pitch below is a separate controlled input.
// Rejected review swing, used only to exercise the collision port.
const samples = [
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
const revised = [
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
function path(rows: readonly Row[], { side }: SwingBy): BatInterval[] {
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

const pitcher = { throws: "R", movement: 0, batterHeightCm: 186 } as const;
const aim = { x: 0, y: (0.9787 - 1.86 * 0.4025) / (1.86 * 0.1325 + RADIUS) };
const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: aim, seen: aim } as const;
const cut = { swing: true, at: flight.arrives, aim } as const;

it.each(["L", "R"] as const)("sweeps a measured %s swing against the actual pitch", (side) => {
  const by: SwingBy = {
    side,
    strategy: "balanced",
    strikes: 0,
    protect: false,
    byHand: true,
    batter: {
      power: 0,
      contact: 0,
      speed: 0,
      stamina: 0,
      movement: 0,
      control: 0,
      velocity: 0,
      fielding: 0,
    },
  };
  const hit = measuredSwing(flight, pitcher, cut, by, samples, path, physics);
  expect(hit?.speed).toBeGreaterThan(0);
  expect(hit?.after).toBeLessThan(0);
  expect(Math.sign(hit!.bat!.direction[0])).toBe(side === "R" ? 1 : -1);
  expect(measuredSwing(flight, pitcher, cut, by, samples, path, physics)).toEqual(hit);
  const changed = measuredSwing(flight, pitcher, cut, by, revised, path, physics);
  expect(changed).not.toBeUndefined();
  expect(changed?.speed).not.toBe(hit!.speed);
  const low = { ...flight, spot: { x: 0, y: -1 } };
  expect(measuredSwing(low, pitcher, cut, by, samples, path, physics)).toBeNull();
  const late = { ...cut, at: cut.at + 0.02 };
  expect(measuredSwing(flight, pitcher, late, by, samples, path, physics)).toBeNull();
});
