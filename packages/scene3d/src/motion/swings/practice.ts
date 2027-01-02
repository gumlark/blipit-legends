/** A single approved middle cut from scripts/physics/swing-trial at 60 Hz.
 * Its hand and shaft sites drive the drill's collision sampler and its picture. */
import type { Vec3 } from "../../field/geometry";
import { mirrorVec } from "../pose";
import { leanInto, legsAllow } from "../reach";
import { ARM_REACH, BAT } from "../skeleton";
import type { BodyPose, MotionParams } from "../types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  length,
  mix,
  normalize,
  rotate,
  scale,
  smooth,
  sub,
} from "../vec";
import {
  alignHands,
  gripOf,
  handOver,
  holdHandle,
  poseOf,
  reachHandle,
  recordedAt,
  STROKE_START,
} from "./recording";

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

const at = ({ from, every, poses }: Swing, t: number): BodyPose =>
  recordedAt(poses, from, every, t);

const cut = (swing: Swing, t: number): BodyPose => holdHandle(at(swing, t));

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
  return alignHands(pose, held, grip, batDir);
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

/** Carry the weight through extension instead of undoing the reach as
 * soon as the hands start coming round. Keep both cleats within reach. */
const extensions = new WeakMap<Impact, Vec3>();
const through = (
  pose: BodyPose,
  impact: Impact,
  side: MotionParams["side"],
  swing: Swing,
  phase: number,
): BodyPose => {
  if (phase < STROKE_START) return pose;
  const share = smooth(phase / 0.08) * smooth((swing.to - phase) / (swing.to - 0.09));
  let body = pose;
  if (share > 0) {
    let shift = extensions.get(impact);
    if (!shift) {
      const end = follow(swing, impact, side, 0.08 - (impact.phase ?? 0));
      shift = sub(reachHandle(end).pelvis, end.pelvis);
      extensions.set(impact, shift);
    }
    body = { ...pose, pelvis: add(pose.pelvis, legsAllow(pose, scale(shift, share))) };
  }
  if (body.gripR === 1) return reachHandle(body);
  return body;
};

export const swungByForce = (
  today: BodyPose,
  seconds: number,
  { impact, side, style = 0.5 }: MotionParams,
  entry: (from: number) => BodyPose,
): BodyPose => {
  if (!table || !impact?.drill) return today;
  const phase = seconds + (impact.phase ?? 0);
  const swing = table;
  const { from, to } = swing;
  if (phase <= from || phase >= to) return today;
  const pose = follow(table, impact, side, seconds);
  const result = handOver(today, pose, phase, from, to, {
    style,
    entry: (from) => entry(from - (impact.phase ?? 0)),
    landing: () => at(swing, STROKE_START),
  });
  return through(result, impact, side, swing, phase);
};
