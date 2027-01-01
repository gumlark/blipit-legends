/** A single approved middle cut from scripts/physics/swing-trial at 60 Hz.
 * Its hand and shaft sites drive the drill's collision sampler and its picture. */
import type { Vec3 } from "../../field/geometry";
import { blendPoses, mirrorVec } from "../pose";
import { leanInto } from "../reach";
import { ARM_REACH, BAT, GRIP, handPoint } from "../skeleton";
import type { BodyPose, MotionParams, Quat } from "../types";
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
  scale,
  slerp,
  smooth,
  sub,
} from "../vec";

type Impact = NonNullable<MotionParams["impact"]>;
type Row = readonly [number, Vec3, Vec3];
interface Swing {
  from: number;
  every: number;
  to: number;
  poses: BodyPose[];
  rows: Row[];
}
let table: Swing | undefined;

/** Loading a recording must never opt another scene in. Only practice adds a drill impact. */
export const loadPracticeMotion = async (): Promise<readonly Row[]> => {
  if (table) return table.rows;
  const { from, every, rows } = (await import("./middle.json")).default;
  if (rows.length < 2 || rows.some((row) => row.length !== 65 || !row.every(Number.isFinite)))
    throw new RangeError("Invalid middle swing");
  const swing: Swing = {
    from,
    every,
    to: from + (rows.length - 1) * every,
    poses: rows.map(poseOf),
    rows: [],
  };
  // Keep an exact zero even though the recording starts 320 ms before the cut.
  for (let ms = -80; ms <= 80; ms += 2) {
    const pose = at(swing, ms / 1000);
    const held = gripOf(pose);
    const axis = normalize(pose.batDir!);
    swing.rows.push([ms, addScaled(held, axis, BAT.knob), addScaled(held, axis, BAT.barrelEnd)]);
  }
  table = swing;
  return swing.rows;
};

/** Seconds over which today's swing hands over to the learned one. */
const HANDOVER_IN = 0.08;
/** Seconds over which it takes the swing back: longer, so that the head and trunk rise, not snap. */
const HANDOVER_OUT = 0.2;

const poseOf = (row: number[]): BodyPose => {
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

const between = (a: BodyPose, b: BodyPose, w: number): BodyPose => ({
  ...blendPoses(a, b, w),
  blades: a.blades &&
    b.blades && [slerp(a.blades[0], b.blades[0], w), slerp(a.blades[1], b.blades[1], w)],
  rolls: a.rolls && b.rolls && [mix1(a.rolls[0], b.rolls[0], w), mix1(a.rolls[1], b.rolls[1], w)],
});
const mix1 = (a: number, b: number, w: number) => a + (b - a) * w;

const at = ({ from, every, poses: rows }: Swing, t: number): BodyPose => {
  const k = clamp((t - from) / every, 0, rows.length - 1);
  const i = Math.min(Math.floor(k), rows.length - 2);
  return between(rows[i], rows[i + 1], k - i);
};

const gripOf = ({ handL, handDirL, palmL }: BodyPose): Vec3 =>
  add(addScaled(handL, handDirL, 0.088), scale(palmL, 0.03));

const cut = (swing: Swing, t: number): BodyPose => {
  const pose = at(swing, t);
  // Interpolating two grips can put the top hand beside the handle, especially when
  // the two bats have different tilts. Leave a hand that is letting go free to follow through.
  const upper = handPoint("r", { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR }, GRIP);
  const off = sub(addScaled(gripOf(pose), pose.batDir!, BAT.topHand), upper);
  const held = smooth(clamp((0.07 - length(off)) / 0.025, 0, 1));
  return { ...pose, handR: addScaled(pose.handR, off, held) };
};

/** Use the very interval which struck the ball, or passed it on a miss.
 * At zero use the exact recorded contact because the play clock rounds to 0.1 ms. */
const handle = (
  swing: Swing,
  pose: BodyPose,
  impact: Impact,
  side: MotionParams["side"],
  seconds: number,
): BodyPose => {
  const own = (v: Vec3) => (side === "L" ? mirrorVec(v) : v);
  const t = seconds + (impact.phase ?? 0);
  const path = impact.stroke;
  const part = path?.find((row) => t <= row.offset + row.duration) ?? path?.at(-1);
  const exact = Math.abs(seconds) < 1e-9 || !part;
  const { direction, pivot, omega } = exact ? impact : part;
  const elapsed = exact ? 0 : clamp(t - part.offset, 0, part.duration);
  const axis = rotate(axisAngle(normalize(omega), length(omega) * elapsed), direction);
  const point = part ? addScaled(pivot, part.velocity, elapsed) : pivot;
  // Beyond the sampled collision window carry the last alignment back to
  // the original follow-through. Never continue the last velocity indefinitely.
  const boundary =
    !exact && Math.abs(t - part.offset - elapsed) > 1e-9 ? at(swing, part.offset + elapsed) : pose;
  const held = gripOf(pose);
  const shift = sub(own(addScaled(point, axis, impact.gripOffset)), gripOf(boundary));
  const weight = smooth(clamp((0.15 - Math.abs(t)) / 0.07, 0, 1));
  const aligned = add(sub(own(axis), boundary.batDir!), pose.batDir!);
  const batDir = normalize(mix(pose.batDir!, aligned, weight));
  const grip = addScaled(held, shift, weight);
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

const adjustments = new WeakMap<Impact, { hips: Vec3; bend: number }>();
/** Share the reach correction over the load and follow-through. Never pull the
 * hips after the barrel from frame to frame. leanInto respects the planted legs. */
const follow = (
  swing: Swing,
  impact: Impact,
  side: MotionParams["side"],
  seconds: number,
): BodyPose => {
  const pose = handle(swing, cut(swing, seconds + (impact.phase ?? 0)), impact, side, seconds);
  let plan = adjustments.get(impact);
  if (!plan) {
    // The upper wrist can be furthest away just after impact. Find one
    // weight shift which accommodates both hands across that interval.
    plan = { hips: [0, 0, 0], bend: 0 };
    const both = { both: true, limit: ARM_REACH * 0.99 };
    for (const time of [-0.026, 0, 0.012, 0.026, 0.04, 0]) {
      const start = handle(swing, cut(swing, time + (impact.phase ?? 0)), impact, side, time);
      const [yaw, pitch, roll] = start.chestRot;
      const moved: BodyPose = {
        ...start,
        pelvis: add(start.pelvis, plan.hips),
        chestRot: [yaw, pitch + plan.bend, roll],
      };
      const reached = leanInto(leanInto(moved, "l", both), "r", both);
      plan = { hips: sub(reached.pelvis, start.pelvis), bend: reached.chestRot[1] - pitch };
    }
    adjustments.set(impact, plan);
  }
  const [yaw, pitch, roll] = pose.chestRot;
  const lean = smooth(clamp((0.24 - Math.abs(seconds)) / 0.2, 0, 1));
  return {
    ...pose,
    pelvis: addScaled(pose.pelvis, plan.hips, lean),
    chestRot: [yaw, pitch + plan.bend * lean, roll],
  };
};

export const swungByForce = (
  today: BodyPose,
  seconds: number,
  { impact, side }: MotionParams,
): BodyPose => {
  if (!table || !impact?.drill) return today;
  const phase = seconds + (impact.phase ?? 0);
  const { from, to } = table;
  if (phase <= from || phase >= to) return today;
  const taken = Math.min((phase - from) / HANDOVER_IN, (to - phase) / HANDOVER_OUT);
  const share = smooth(clamp(taken, 0, 1));
  const pose = follow(table, impact, side, seconds);
  if (share >= 1) return pose;
  // The extra shoulder, spine and foot rotations hand over
  // by the same share, or a shoulder and a toe would jump at the ends.
  const rolls = pose.rolls && ([pose.rolls[0] * share, pose.rolls[1] * share] as const);
  return { ...between(today, pose, share), blades: pose.blades, rolls, learned: share };
};
