import type { Vec3 } from "../field/geometry";
import { clamp, scale } from "../motion/vec";
import type { Knock } from "./types";

/** Seconds in which the muscles of an arm stop it and turn it round. */
const STOPS = 0.09;
/** After this many of those it is back within a millimeter or two. */
const OVER = 9;
/** Seconds before `until` over which he takes the glove along by force. */
const TAKES = 0.15;

/**
 * Metres that a glove is off `after` seconds from the ball: an arm held by its muscles as by a
 * spring that doesn't swing past, so it is farthest back after `STOPS`.
 */
export const knockAt = ({ t, speed, until }: Knock, after: number): Vec3 | null => {
  const left = until - t - after;
  if (after <= 0 || after >= OVER * STOPS || left <= 0) return null;
  const free = clamp(left / TAKES, 0, 1);
  return scale(speed, after * Math.exp(-after / STOPS) * free * free * (3 - 2 * free));
};
