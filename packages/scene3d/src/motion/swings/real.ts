/**
 * Swings that were swung by forces (story 18.68): muscles, joints, fingers on the bat and feet on
 * the ground, worked out ahead by scripts/physics/swing-trial. Drawn once `loadRealSwings` has run.
 *
 * Picture only. The engine still says where the bat is at the ball and what becomes of the ball.
 */
import type { Vec3 } from "../../field/geometry";
import { blendPoses, mirrorVec } from "../pose";
import { leanInto } from "../reach";
import { ARM_REACH, BAT } from "../skeleton";
import type { BodyPose, MotionParams } from "../types";
import { addScaled, axisAngle, clamp, length, mix, normalize, rotate, smooth, sub } from "../vec";
import {
  alignHands,
  gripOf,
  handOver,
  holdHandle,
  poseOf,
  recordedAt,
  STROKE_START,
} from "./recording";

interface Table {
  FROM: number;
  EVERY: number;
  SWINGS: Record<string, number[][]>;
}

/** Every pose read once, and where each swing meets its ball, so that a picture costs only blends. */
interface Swings {
  from: number;
  every: number;
  to: number;
  poses: Record<string, BodyPose[]>;
  meets: Record<string, Vec3>;
  adjustments: WeakMap<NonNullable<MotionParams["impact"]>, Adjustment>;
}

let table: Swings | null = null;

export const loadRealSwings = async (): Promise<void> => {
  const { FROM, EVERY, SWINGS } = (await import("./data.json")).default as unknown as Table;
  const poses = Object.fromEntries(
    Object.entries(SWINGS).map(([name, rows]) => [name, rows.map(poseOf)]),
  );
  const rows = SWINGS.middle.length;
  table = {
    from: FROM,
    every: EVERY,
    to: FROM + (rows - 1) * EVERY,
    poses,
    meets: {},
    adjustments: new WeakMap(),
  };
  for (const name of Object.keys(poses)) {
    const pose = at(name, 0);
    table.meets[name] = barrelOf(pose);
  }
};
/** Where the barrel of each learned swing meets its own ball. */
export const swingMeets = (): Record<string, Vec3> => (table as Swings).meets;
export const dropRealSwings = (): void => {
  table = null;
};

const at = (name: string, t: number): BodyPose => {
  const { from, every, poses } = table as Swings;
  return recordedAt(poses[name], from, every, t);
};

/** Where the sweet spot of a learned pose's bat is. */
export const barrelOf = (pose: BodyPose): Vec3 =>
  addScaled(gripOf(pose), pose.batDir as Vec3, BAT.sweetSpot);

/** How much of each learned swing a pitch takes, by where the barrel has to get to. */
const shares = (target: Vec3): [string, number][] => {
  const { meets } = table as Swings;
  const middle = meets.middle;
  // Height is up; inside and outside are toward and away from the batter, who faces the plate (z).
  const part = (axis: 1 | 2, one: string, other: string): [string, number] => {
    const off = target[axis] - middle[axis];
    const reach = meets[one][axis] - middle[axis];
    if (off * reach >= 0) return [one, clamp(off / reach, 0, 1)];
    return [other, clamp(off / (meets[other][axis] - middle[axis]), 0, 1)];
  };
  const [row, height] = part(1, "high", "low");
  const [column, reach] = part(2, "outside", "inside");
  const corner = row + (column === "outside" ? "Outside" : "Inside");
  if (!meets[corner])
    return [
      [row, height],
      [column, reach],
    ];
  // Bilinear interpolation gives the corner its full swing where both axes meet.
  return [
    [row, height * (1 - reach)],
    [column, reach * (1 - height)],
    [corner, height * reach],
  ];
};

export const learnedSwing = (t: number, target: Vec3): BodyPose => {
  let pose = at("middle", t);
  const parts = shares(target);
  // The middle swing has what the others leave of it, so a pitch where one of them meets its ball
  // is drawn as that one.
  let taken = Math.max(0, 1 - parts.reduce((sum, [, share]) => sum + share, 0));
  for (const [name, share] of parts) {
    if (share <= 0) continue;
    taken += share;
    pose = blendPoses(pose, at(name, t), share / taken);
  }
  return holdHandle(pose);
};

/** The engine's bat at the ball, which the drawn one is on for a moment around contact. */
const onTheBall = (pose: BodyPose, { impact, side }: MotionParams, seconds: number): BodyPose => {
  if (!impact || Math.abs(seconds) >= 0.045) return pose;
  const { pivot, direction, omega, gripOffset } = impact;
  const axis = rotate(axisAngle(normalize(omega), length(omega) * seconds), direction);
  const weight = smooth((0.045 - Math.abs(seconds)) / 0.035);
  // The engine's bat is given as it is; the pose is a right-handed hitter's until it is mirrored.
  const own = (v: Vec3) => (side === "L" ? mirrorVec(v) : v);
  // Both hands go with the bat, moved and turned about its grip, so neither leaves the handle.
  const held = gripOf(pose);
  const batDir = normalize(mix(pose.batDir as Vec3, own(axis), weight));
  const grip = mix(held, own(addScaled(pivot, axis, gripOffset)), weight);
  return alignHands(pose, held, grip, batDir);
};

interface Adjustment {
  target: Vec3;
  side: MotionParams["side"];
  hips: Vec3;
  bend: number;
  grip: Vec3;
}

// Work out the reach at contact once. Following the hands frame by frame would pull the
// hitter's weight as fast as the barrel. The engine's pivot and speed never change.
const reach = (target: Vec3, params: MotionParams): Adjustment => {
  const swings = table as Swings;
  const token = params.impact!;
  const last = swings.adjustments.get(token);
  if (last && last.side === params.side && target.every((v, i) => v === last.target[i]))
    return last;
  const start = learnedSwing(0, target);
  const held = onTheBall(start, params, 0);
  const both = { both: true, limit: ARM_REACH * 0.99 };
  const reached = leanInto(leanInto(held, "l", both), "r", both);
  const [x, y, z] = sub(reached.pelvis, start.pelvis);
  // Keep the same balance limit as a recorded swing.
  const k = Math.min(1, 0.2 / Math.max(1e-6, Math.hypot(x, z)));
  const plan: Adjustment = {
    target,
    side: params.side,
    hips: [x * k, y, z * k],
    bend: reached.chestRot[1] - start.chestRot[1],
    grip: sub(gripOf(held), gripOf(start)),
  };
  swings.adjustments.set(token, plan);
  return plan;
};

const reaching = (pose: BodyPose, plan: Adjustment, seconds: number): BodyPose => {
  const [yaw, pitch, roll] = pose.chestRot;
  const t = Math.abs(seconds);
  const lean = smooth(clamp((0.24 - t) / 0.225, 0, 1));
  const move = smooth(clamp((0.16 - t) / 0.15, 0, 1));
  return {
    ...pose,
    pelvis: addScaled(pose.pelvis, plan.hips, lean),
    chestRot: [yaw, pitch + plan.bend * lean, roll],
    handL: addScaled(pose.handL, plan.grip, move),
    handR: addScaled(pose.handR, plan.grip, move),
  };
};

/**
 * Today's swing with the learned one in its place around contact. `seconds` are from contact; the
 * pose and `target` are a right-handed hitter's.
 */
export const swungByForce = (
  today: BodyPose,
  seconds: number,
  target: Vec3,
  params: MotionParams,
  entry?: (from: number) => BodyPose,
): BodyPose => {
  if (!table || !params.impact) return today;
  const { from, to } = table;
  if (seconds <= from || seconds >= to) return today;
  const trial = reaching(learnedSwing(seconds, target), reach(target, params), seconds);
  const pose = onTheBall(trial, params, seconds);
  return handOver(
    today,
    pose,
    seconds,
    from,
    to,
    entry && {
      style: params.style ?? 0.5,
      entry,
      landing: () => learnedSwing(STROKE_START, target),
    },
  );
};
