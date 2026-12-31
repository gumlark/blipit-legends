/**
 * Swings that were swung by forces (story 18.68): muscles, joints, fingers on the bat and feet on
 * the ground, worked out ahead by scripts/physics/swing-trial. Drawn once `loadRealSwings` has run.
 *
 * Picture only. The engine still says where the bat is at the ball and what becomes of the ball.
 */
import type { Vec3 } from "../../field/geometry";
import { blendPoses, mirrorVec } from "../pose";
import { BAT } from "../skeleton";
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
}

let table: Swings | null = null;

export const loadRealSwings = async (): Promise<void> => {
  const { FROM, EVERY, SWINGS } = (await import("./data.json")).default as unknown as Table;
  const poses = Object.fromEntries(
    Object.entries(SWINGS).map(([name, rows]) => [name, rows.map(poseOf)]),
  );
  const rows = SWINGS.middle.length;
  table = { from: FROM, every: EVERY, to: FROM + (rows - 1) * EVERY, poses, meets: {} };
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

const at = (name: string, t: number): BodyPose => {
  const { from, every, poses } = table as Swings;
  const rows = poses[name];
  const k = clamp((t - from) / every, 0, rows.length - 1);
  const i = Math.min(Math.floor(k), rows.length - 2);
  return between(rows[i], rows[i + 1], k - i);
};

const gripOf = ({ handL, handDirL, palmL }: BodyPose): Vec3 =>
  add(addScaled(handL, handDirL, 0.088), scale(palmL, 0.03));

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
  return [part(1, "high", "low"), part(2, "outside", "inside")];
};

export const learnedSwing = (t: number, target: Vec3): BodyPose => {
  let pose = at("middle", t);
  const parts = shares(target);
  // The middle swing has what the others leave of it, so a pitch where one of them meets its ball
  // is drawn as that one.
  let taken = Math.max(0, 1 - parts[0][1] - parts[1][1]);
  for (const [name, share] of parts) {
    if (share <= 0) continue;
    taken += share;
    pose = between(pose, at(name, t), share / taken);
  }
  return pose;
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

/**
 * Today's swing with the learned one in its place around contact. `seconds` are from contact; the
 * pose and `target` are a right-handed hitter's.
 */
export const swungByForce = (
  today: BodyPose,
  seconds: number,
  target: Vec3,
  params: MotionParams,
): BodyPose => {
  if (!table || !params.impact) return today;
  const { from, to } = table;
  if (seconds <= from || seconds >= to) return today;
  const taken = Math.min((seconds - from) / HANDOVER_IN, (to - seconds) / HANDOVER_OUT);
  const share = smooth(clamp(taken, 0, 1));
  const pose = onTheBall(learnedSwing(seconds, target), params, seconds);
  if (share >= 1) return pose;
  // The shoulder blades, the spine and the rolled feet only the learned swing has: they hand over
  // by the same share, or a shoulder and a toe would jump at the ends.
  const rolls = pose.rolls && ([pose.rolls[0] * share, pose.rolls[1] * share] as const);
  return { ...between(today, pose, share), blades: pose.blades, rolls, learned: share };
};
