import type { Vec3 } from "../../field/geometry";
import { stance } from "../clips/batting";
import { blendPoses } from "../pose";
import { leanInto } from "../reach";
import { ARM_REACH, BAT, GRIP, handPoint } from "../skeleton";
import type { BodyPose, Quat } from "../types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  cross,
  dot,
  length,
  mix,
  normalize,
  rotate,
  smooth,
  sub,
} from "../vec";

/** Seconds over which today's swing hands over to the learned one. */
const HANDOVER_IN = 0.08;
/** The return is longer to let the head and trunk rise smoothly. */
const HANDOVER_OUT = 0.2;

export const poseOf = (row: number[]): BodyPose => {
  let at = 0;
  const take = (n: number) => row.slice(at, (at += n));
  const v = () => take(3) as unknown as Vec3;
  const [pelvis, pelvisRot, chestRot, headRot] = [v(), v(), v(), v()];
  const [handL, handR, handDirL, handDirR, palmL, palmR] = [v(), v(), v(), v(), v(), v()];
  const [elbowL, elbowR, kneeL, kneeR, footL, footR] = [v(), v(), v(), v(), v(), v()];
  const footRotL = take(2) as unknown as [number, number];
  const footRotR = take(2) as unknown as [number, number];
  const batDir = v();
  const blades = [take(4), take(4)] as unknown as [Quat, Quat];
  const rolls = take(2) as unknown as [number, number];
  return {
    pelvis, pelvisRot, chestRot, headRot, handL, handR, handDirL, handDirR, palmL, palmR,
    elbowL, elbowR, kneeL, kneeR, footL, footR, footRotL, footRotR, batDir, blades, rolls,
    gripL: 1, gripR: 1,
  }; // prettier-ignore
};

/** Interpolate the recording in its own local frame before applying a reach correction. */
export const recordedAt = (
  rows: readonly BodyPose[],
  from: number,
  every: number,
  t: number,
): BodyPose => {
  const k = clamp((t - from) / every, 0, rows.length - 1);
  const i = Math.min(Math.floor(k), rows.length - 2);
  return blendPoses(rows[i], rows[i + 1], k - i);
};

export const gripOf = ({ handL, handDirL, palmL }: BodyPose): Vec3 =>
  handPoint("l", { wrist: handL, dir: handDirL, palm: palmL }, GRIP);

export const holdHandle = (pose: BodyPose): BodyPose => {
  // Interpolating two grips can put the top hand beside the handle, especially when
  // the two bats have different tilts. Leave a hand that is letting go free to follow through.
  const upper = handPoint("r", { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR }, GRIP);
  const off = sub(addScaled(gripOf(pose), pose.batDir!, BAT.topHand), upper);
  const held = smooth(clamp((0.07 - length(off)) / 0.025, 0, 1));
  return { ...pose, handR: addScaled(pose.handR, off, held) };
};

/** Rotate both hands around the same lower grip without changing their separation. */
export const alignHands = (pose: BodyPose, held: Vec3, grip: Vec3, batDir: Vec3): BodyPose => {
  const about = cross(pose.batDir as Vec3, batDir);
  const turn = axisAngle(normalize(about), Math.atan2(length(about), dot(pose.batDir as Vec3, batDir))); // prettier-ignore
  const moved = (at: Vec3) => add(grip, rotate(turn, sub(at, held)));
  return {
    ...pose,
    handL: moved(pose.handL),
    handR: moved(pose.handR),
    handDirL: rotate(turn, pose.handDirL),
    handDirR: rotate(turn, pose.handDirR),
    palmL: rotate(turn, pose.palmL),
    palmR: rotate(turn, pose.palmR),
    batDir,
  };
};

/** First sampled instant of the measured stroke, in seconds from the planned cut. */
export const STROKE_START = -0.08;
/** Settle the shoulders over the supported legs before either arm hits
 * its reach limit. The hands stay on the measured handle. */
export const reachHandle = (pose: BodyPose): BodyPose => {
  const both = { both: true, limit: ARM_REACH * 0.994 };
  return leanInto(leanInto(pose, "l", both), "r", both);
};

const balanced = stance(0);
const offset = (set: number[], base: number[]): Vec3 => [
  set[0] - base[0],
  set[1] - base[1],
  set[2] - base[2],
];

/** Carry the difference from a balanced setup into the gather. The amount
 * comes from this hitter's hand set and hip height. Both fade out before
 * the first measured interval. The lead boot lands once from the hitter's
 * own kick, without taking a second step from the start of the recording. */
const gather = (
  pose: BodyPose,
  style: number,
  entry: BodyPose,
  landing: BodyPose,
  progress: number,
  learned: number,
): BodyPose => {
  const set = stance(clamp(style, 0, 1));
  const share = (1 - progress) * learned;
  const hips = addScaled(pose.pelvis, offset(set.pelvis, balanced.pelvis), share);
  const hands = offset(set.bat, balanced.bat);
  return {
    ...pose,
    pelvis: hips,
    handL: addScaled(pose.handL, hands, share),
    handR: addScaled(pose.handR, hands, share),
    footL: mix(entry.footL, landing.footL, progress),
    footRotL: [
      entry.footRotL[0] * (1 - progress) + landing.footRotL[0] * progress,
      entry.footRotL[1] * (1 - progress) + landing.footRotL[1] * progress,
    ],
  };
};

interface Stride {
  style: number;
  entry: (from: number) => BodyPose;
  landing: () => BodyPose;
}

/** Blend the swing into its neighbors at the time stored in the recording. */
export const handOver = (
  today: BodyPose,
  pose: BodyPose,
  time: number,
  from: number,
  to: number,
  stride?: Stride,
): BodyPose => {
  const taken = Math.min((time - from) / HANDOVER_IN, (to - time) / HANDOVER_OUT);
  const learned = smooth(taken);
  if (stride && time < STROKE_START) {
    const progress = smooth((time - from) / (STROKE_START - from));
    const loaded = gather(
      blendPoses(today, pose, learned),
      stride.style,
      stride.entry(from),
      stride.landing(),
      progress,
      learned,
    );
    return reachHandle(holdHandle(loaded));
  }
  if (taken >= 1) return pose;
  return holdHandle({ ...blendPoses(today, pose, learned), learned });
};
