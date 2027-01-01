import type { Vec3 } from "../field/geometry";
import type { Quat } from "../motion/types";
import { cross, dot, length, rotate, scale } from "../motion/vec";

/** Signed departure from the pose at impact, in parent axes and radians.
 * The short arc makes q and -q describe the same departure. */
export const jointTravel = ([x, y, z, w]: Quat): Vec3 => {
  const sin = Math.hypot(x, y, z);
  if (sin < 1e-10) return [0, 0, 0];
  return scale([x, y, z], ((w < 0 ? -2 : 2) * Math.atan2(sin, Math.abs(w))) / sin);
};

/** A passive stop for combined bend and side tilt, independent of twist.
 * Relative to the impact pose. The two bodies receive opposite impulses.
 * Spring and damping are estimates in N m/rad and N m s/rad for the reference frame. */
export const tiltStop = (rotation: Quat, rate: Vec3, limit: number): Vec3 => {
  const up = rotate(rotation, [0, 1, 0]);
  const across = cross([0, 1, 0], up);
  const far = length(across);
  const excess = Math.atan2(far, up[1]) - limit;
  if (excess <= 0 || far < 1e-10) return [0, 0, 0];
  const axis = scale(across, 1 / far);
  const outward = Math.max(0, dot(rate, axis));
  return scale(axis, -(1400 * excess + 45 * outward));
};
