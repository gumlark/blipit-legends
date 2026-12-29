import type { GroundPoint } from "./geometry";
import { FENCE_HEIGHT, fenceDistance, RUBBER_DISTANCE } from "./geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "./ground";

const FT = 0.3048;
const BASE_PATH = 90 * FT;
/** The dirt round home plate and round each bag. */
const CIRCLE = 13 * FT;
/** The lanes of dirt from home toward first and third, to where the infield's own dirt begins. */
const LANE = { half: 3.2 * FT, ends: 21 } as const;
/** Metres of warning track in front of the fence. */
const TRACK = 4.6;
/** Metres of dirt on the foul side of the lines, past first and third. */
const PAST_LINE = 2.3;

/** How far out from home toward the fence a place is, 1 at the fence. Beyond the foul lines too. */
const shareToFence = ([x, z]: GroundPoint): number =>
  Math.hypot(x, z) / fenceDistance(Math.atan2(x, -z));

/** Whether it is between the foul lines. */
export const isFair = ([x, z]: GroundPoint): boolean => Math.abs(x) <= -z;

/** Whether the ground here is dirt and not grass, by the same lines as `groundColor` draws them. */
export const isOnDirt = (at: GroundPoint): boolean => {
  const [x, z] = at;
  if (Math.hypot(x, z) < CIRCLE || Math.hypot(x, z - MOUND_CENTRE_Z) < MOUND_RADIUS) return true;
  // Metres along the first-base line, and along the one to third.
  const a = (x - z) * Math.SQRT1_2;
  const b = (-x - z) * Math.SQRT1_2;
  const isInLane = (along: number, off: number): boolean =>
    Math.abs(off) < LANE.half && along > 0 && along < LANE.ends;
  if (isInLane(a, b) || isInLane(b, a)) return true;
  if (isFair(at) && (1 - shareToFence(at)) * fenceDistance(Math.atan2(x, -z)) < TRACK) return true;
  const isInArc = Math.hypot(x, z + RUBBER_DISTANCE) < 95 * FT && Math.min(a, b) > -PAST_LINE;
  if (!isInArc || Math.max(a, b) < LANE.ends) return false;
  const isInSquare =
    Math.min(a, b, BASE_PATH - a, BASE_PATH - b) > 3 * FT &&
    [
      [BASE_PATH, 0],
      [0, BASE_PATH],
      [BASE_PATH, BASE_PATH],
    ].every(([p, q]) => Math.hypot(a - p, b - q) > CIRCLE);
  return !isInSquare;
};

/** Metres in front of the fence or behind it in which a ball that turns has come off it. */
const AT_FENCE = 1.5;

/** Whether something here, `height` metres up, touches the fence. */
export const isAtFence = (at: GroundPoint, height: number): boolean =>
  isFair(at) &&
  height <= FENCE_HEIGHT + 0.3 &&
  Math.abs(shareToFence(at) - 1) * fenceDistance(Math.atan2(at[0], -at[1])) < AT_FENCE;

/** Whether this is beyond the fence, where there is no field any more. */
export const isPastFence = (at: GroundPoint): boolean => isFair(at) && shareToFence(at) > 1;
