import type { Vec3 } from "../field/geometry";
import { addScaled, clamp, cross, dot, length, normalize, reject, scale, sub } from "../motion/vec";

/** Forearm radius in model metres, matching the fall capsule. */
const CLEARANCE = 0.04;

type Arm = { joint: Vec3; bend: Vec3; end: Vec3 };
const UP: Vec3 = [0, 1, 0];

/** Elbow angle about the shoulder-wrist line, measured from above the arm.
 * Interpolate on the arc over the ground so it never snaps between the two
 * possible contact positions when a rolling arm points straight down. */
export const bendAngle = (shoulder: Vec3, { bend, end }: Arm): number => {
  const axis = normalize(sub(end, shoulder));
  return Math.atan2(dot(bend, cross(axis, UP)), bend[1]);
};

/** Keep the planted wrist and both arm lengths. Restrict the bend to the
 * part of its circle above the ground. */
export const supportElbow = (shoulder: Vec3, arm: Arm, angle?: number): Vec3 => {
  const { joint, bend, end } = arm;
  if (angle === undefined && joint[1] >= CLEARANCE) return bend;
  const axis = normalize(sub(end, shoulder));
  const vertical = reject(UP, axis);
  const radius = dot(sub(joint, shoulder), bend);
  const rise = radius * length(vertical);
  if (rise < 1e-8) return bend;
  const centre = joint[1] - radius * bend[1];
  const limit = Math.acos(clamp((CLEARANCE - centre) / rise, -1, 1));
  const turn = clamp(angle ?? bendAngle(shoulder, arm), -limit, limit);
  const up = normalize(vertical);
  return addScaled(scale(up, Math.cos(turn)), cross(axis, up), Math.sin(turn));
};
