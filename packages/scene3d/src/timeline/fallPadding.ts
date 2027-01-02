import { fenceDistance, type GroundPoint, type Vec3 } from "../field/geometry";
import { ANKLE_HEIGHT, BALL_HEIGHT, SIDES } from "../motion/skeleton";
import { jointsOf } from "../motion/solver";
import type { BodyPose } from "../motion/types";
import { type FallPad, RADII } from "../physics/bodyFall";
import { WALL, wallHeightAt } from "../renderer/ballpark/layout";
import type { Root } from "./sampling";

/** The same straight panels that carry the padding, in the player's axes. */
export const nearbyPads = ({ at: [x, z], yaw }: Root, size: number) => {
  const pads: FallPad[] = [];
  if (-z < Math.abs(x) - 3 * size || Math.hypot(x, z) < fenceDistance(Math.PI / 4) - 3 * size)
    return pads;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let i = 1; i < WALL.length; i++) {
    const a = WALL[i - 1]!;
    const b = WALL[i]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (!length || Math.hypot(a.x - x, a.z - z) > length + 3 * size) continue;
    const nx = dz / length;
    const nz = -dx / length;
    const along = ((a.x - x) * dx + (a.z - z) * dz) / length;
    if (along > 3 * size || along + length < -3 * size) continue;
    const distance = ((a.x - x) * nx + (a.z - z) * nz) / size;
    if (Math.abs(distance) > 3) continue;
    const normal: GroundPoint = [nx * c - nz * s, nx * s + nz * c];
    pads.push({
      distance,
      normal,
      height: wallHeightAt((a.u + b.u) / 2) / size,
      middle: (along + length / 2) / size,
      half: length / (2 * size),
    });
  }
  return pads;
};

/** Reconcile solved joints with the same panels while blending back into authored movement. */
export const clearPadding = (pose: BodyPose, root: Root, size: number): BodyPose => {
  const pads = nearbyPads(root, size);
  if (!pads.length) return pose;
  const j = jointsOf(pose);

  let x = 0;
  let z = 0;
  const part = ([px, y, pz]: Vec3, radius: number) => {
    for (const {
      normal: [nx, nz],
      distance,
      height,
      middle,
      half,
    } of pads) {
      if (y - radius > height || Math.abs(-nz * px + nx * pz - middle) > half + radius) continue;
      const depth = (px + x) * nx + (pz + z) * nz + radius - distance;
      if (depth > 0) {
        x -= nx * depth;
        z -= nz * depth;
      }
    }
  };
  part(j.pelvis, RADII.pelvis);
  part(j.spine_03, RADII.chest);
  part(j.head, RADII.head);
  for (const side of SIDES) {
    part(j[`upperarm_${side}`], RADII.upperarm);
    part(j[`lowerarm_${side}`], RADII.upperarm);
    part(j[`hand_${side}`], RADII.forearm);
    part(j[`fingers_${side}`], 0.025);
    part(j[`calf_${side}`], RADII.thigh);
    part(j[`foot_${side}`], ANKLE_HEIGHT);
    part(j[`ball_${side}`], BALL_HEIGHT);
  }
  if (!x && !z) return pose;
  const shift = ([a, b, c]: Vec3): Vec3 => [a + x, b, c + z];
  return {
    ...pose,
    pelvis: shift(pose.pelvis),
    footL: shift(pose.footL),
    footR: shift(pose.footR),
    handL: shift(pose.handL),
    handR: shift(pose.handR),
  };
};
