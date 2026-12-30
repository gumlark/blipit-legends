import type { Vec3 } from "../field/geometry";
import { BUCKET, ON_BAIL, tippedAt } from "../motion/clips/bucket";
import { handPoint } from "../motion/skeleton";
import type { Quat } from "../motion/types";
import { add, axisAngle, cross, fromBasis, multiply, normalize, rotate } from "../motion/vec"; // prettier-ignore
import { sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

export { BUCKET } from "../motion/clips/bucket";

/** The middle of the bucket's rim, and how it is turned. Upright its open end is up. */
export interface BucketPose {
  at: Vec3;
  turn: Quat;
  /** The way the bail stands, which hangs from the hand. */
  bail: Quat;
}

const UP: Vec3 = [0, 1, 0];

/** The bucket in somebody's right hand. It hangs from it, and goes over with a push from below. */
export const bucketOf = (track: ActorTrack, time: number): BucketPose => {
  const { root, scale, pose } = sampleActor(track, time);
  const hand = { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR };
  const top = toWorld(root, scale, handPoint("r", hand, ON_BAIL));
  // The bail lies across the hand, from one side of the bucket to the other.
  const [c, s] = [Math.cos(root.yaw), Math.sin(root.yaw)];
  const [x, , z] = cross(pose.handDirR, pose.palmR);
  const across = normalize([x * c + z * s, 0, z * c - x * s]);
  const bail = fromBasis(across, UP, cross(across, UP));
  const pours = track.segments.find(({ motion, t0, t1 }) => motion === "bucket_pour" && time >= t0 && time < t1); // prettier-ignore
  const tip = pours ? tippedAt(time - pours.t0 + pours.offset) : 0;
  return {
    at: add(top, [0, -BUCKET.bail, 0]),
    bail,
    turn: multiply(bail, axisAngle([1, 0, 0], tip)),
  };
};

/** Where a point of the bucket is: `out` from its middle line, and `down` from the rim. */
export const inBucket = ({ at, turn }: BucketPose, [x, down, z]: Vec3): Vec3 =>
  add(at, rotate(turn, [x, -down, z]));
