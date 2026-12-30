import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, GRAVITY } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { lawnHeight } from "@blipit/scene3d/field/lawn";
import { angleOf, BATTERS_EYE, distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flight, flightPosition } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;

const STEP = 0.01;
/** Metres that a ball comes back off the big wall while it falls down along it. */
const COMES_BACK = 2.4;
/** The little hop on the grass, seconds and metres. */
const HOPS = 0.4;
const HOPS_ON = 0.9;

/** On the grass at a place, with the ball's middle above it. */
const onGrass = (x: number, z: number): Vec3 => [x, groundHeight(x, z) + BALL_RADIUS, z];
/** So many metres farther from home plate, or nearer. */
const further = ([x, , z]: Vec3, metres: number): Vec3 => {
  const k = 1 + metres / Math.hypot(x, z);
  return onGrass(x * k, z * k);
};

/** Metres before and behind the wall in which a ball meets it. One that went over it falls behind. */
const BEFORE = 0.1;
const BEHIND = 0.5;

const meetsWall = ([x, y, z]: Vec3): boolean => {
  if (y >= BATTERS_EYE.top || z > 0 || Math.abs(angleOf(x, z)) >= BATTERS_EYE.half) return false;
  const past = -distanceToWall(x, z) - BATTERS_EYE.out;
  return past >= -BEFORE && past < BEHIND;
};

/** Metres under the grass at which the middle of a ball went through it. */
const THROUGH = 0.02;
/** Whether the play was recorded without the grass. The engine knows it now, but older games don't. */
const sinks = (flies: Flight[], gone: number): boolean =>
  flies.some((leg) => {
    for (let t = Math.max(leg.t0, gone); t <= leg.t1; t += STEP) {
      const [x, y, z] = flightPosition(leg, t);
      if (y < (lawnHeight(x, z) ?? -Infinity) - THROUGH) return true;
    }
    return false;
  });

/**
 * A ball that leaves the park in straight center comes down on the grass there, or against the big
 * wall behind it. The engine is done with it once it strikes that wall, and this lets it drop. Null
 * for one that goes anywhere else.
 */
export const behindCenter = (
  flies: Flight[],
  gone: number,
): { flies: Flight[]; t: number; at: Vec3 } | null => {
  const wasThrough = sinks(flies, gone);
  for (const [i, leg] of flies.entries()) {
    for (let t = Math.max(leg.t0, gone); t <= leg.t1; t += STEP) {
      const at = flightPosition(leg, t);
      const before = flies.slice(0, i);
      if (meetsWall(at)) {
        const foot = further(at, -COMES_BACK);
        const falls = Math.sqrt((2 * Math.max(0.05, at[1] - foot[1])) / 9.8);
        const fallen = t + falls;
        const rests = further(foot, -HOPS_ON);
        return {
          flies: [
            ...before,
            { ...leg, t1: t, to: at },
            flight(t, fallen, at, foot),
            flight(fallen, fallen + HOPS, foot, rests),
          ],
          t: fallen + HOPS,
          at: rests,
        };
      }
      const grass = wasThrough ? lawnHeight(at[0], at[2]) : null;
      if (grass === null || at[1] > grass + BALL_RADIUS) continue;
      const lands = onGrass(at[0], at[2]);
      const isNearWall = -distanceToWall(at[0], at[2]) > BATTERS_EYE.out - 1.5;
      const rests = further(lands, isNearWall ? -HOPS_ON : HOPS_ON);
      return {
        flies: [...before, { ...leg, t1: t, to: lands }, flight(t, t + HOPS, lands, rests)],
        t: t + HOPS,
        at: rests,
      };
    }
  }
  const last = flies[flies.length - 1];
  if (!last || lawnHeight(last.to[0], last.to[2]) === null) return null;
  // It bounced there, and lies down where the engine left it.
  const at = onGrass(last.to[0], last.to[2]);
  const falls = Math.max(0.05, Math.sqrt((2 * Math.max(0, last.to[1] - at[1])) / GRAVITY));
  return {
    flies: [...flies, flight(last.t1, last.t1 + falls, last.to, at)],
    t: last.t1 + falls,
    at,
  };
};
