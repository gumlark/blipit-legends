import type { Vec3 } from "../field/geometry";
import { HOLDS_BRUSH } from "../motion/clips/betweenField";
import { handPoint } from "../motion/skeleton";
import type { Quat } from "../motion/types";
import { axisAngle, cross, fromBasis, multiply } from "../motion/vec";
import { sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

/** The small brush out of an umpire's ball bag, in metres: a wooden block with bristles under it. */
export const BRUSH = { long: 0.1, wide: 0.036, block: 0.024, bristles: 0.045 } as const;
/** The middle of the block, from the wrist: between the fingers and the thumb. */
const IN_FINGERS = { along: 0.125, out: 0.03 } as const;

/** The middle of the block and how it is turned, with x along it and the bristles toward -y. */
export interface BrushPose {
  at: Vec3;
  turn: Quat;
}

/** The brush in the plate umpire's right hand, or null while it is in his bag. */
export const brushOf = (track: ActorTrack, time: number): BrushPose | null => {
  const brushing = track.segments.find(
    ({ motion, t0, t1 }) => motion === "umpire_dust" && time >= t0 && time < t1,
  );
  if (!brushing) return null;
  const into = time - brushing.t0 + brushing.offset;
  if (into < HOLDS_BRUSH.from || into > HOLDS_BRUSH.until) return null;
  const { root, scale, pose } = sampleActor(track, time);
  const hand = { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR };
  const up: Vec3 = [-hand.dir[0], -hand.dir[1], -hand.dir[2]];
  // The bristles go on where his fingers point, and the block lies across them.
  const across = cross(up, hand.palm);
  return {
    at: toWorld(root, scale, handPoint("r", hand, IN_FINGERS)),
    turn: multiply(axisAngle([0, 1, 0], root.yaw), fromBasis(across, up, cross(across, up))),
  };
};
