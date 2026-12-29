import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { distance, GRAVITY } from "@blipit/scene3d/field/geometry";

/** Air density times the ball's cross section over twice its mass, a metre, on a mild day. */
const AIR = 0.0173;
/** The engine's drag on a fast ball. */
const DRAG = 0.34;
/** Lift of four seams with the backspin the ball is drawn with, thrown from a three-quarter arm. */
const LIFT = 0.18;
/** Backspin slows the fall. No fielder makes a ball rise. */
const MOST_LIFT = 0.6 * GRAVITY;

/**
 * What the air does to a throw, on top of gravity: it leaves the hand faster than it arrives,
 * and backspin keeps it lower on its way. The engine only tells the time and both ends.
 */
export const throwCarry = (from: Vec3, to: Vec3, seconds: number): Vec3 => {
  const far = distance([from[0], from[2]], [to[0], to[2]]);
  if (far < 1e-6 || seconds < 1e-6) return [0, 0, 0];
  const push = AIR * (far / seconds) ** 2;
  const slows = (n: 0 | 2) => (-DRAG * push * (to[n] - from[n])) / far;
  return [slows(0), Math.min(MOST_LIFT, LIFT * push), slows(2)];
};
