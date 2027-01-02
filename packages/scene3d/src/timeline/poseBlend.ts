import type { Vec3 } from "../field/geometry";
import { blendArms, mixFingers, mixLoose } from "../motion";
import { FOREARM, UPPER_ARM } from "../motion/arms";
import { shoulderOf } from "../motion/frame";
import { mixSwing } from "../motion/pose";
import { REST_SKELETON, SIDES } from "../motion/skeleton";
import { solveJoint, solveTorso } from "../motion/solver";
import type { BodyPose } from "../motion/types";
import {
  add,
  conjugate,
  fromYawPitchRoll,
  rotate,
  slerp,
  sub,
  toYawPitchRoll,
} from "../motion/vec";
import { bendAngle, supportElbow } from "./rollSupport";

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

const mixTuple = <T extends readonly number[]>(a: T, b: T, k: number): T =>
  a.map((v, i) => mix(v, b[i], k)) as unknown as T;

const mixAngles = <T extends readonly number[]>(a: T, b: T, k: number): T =>
  a.map((v, i) => {
    const d = Math.atan2(Math.sin(b[i] - v), Math.cos(b[i] - v));
    return v + d * k;
  }) as unknown as T;

const mixDirection = (a: Vec3, b: Vec3, k: number): Vec3 => {
  const v = mixTuple(a, b, k);
  const n = Math.hypot(v[0], v[1], v[2]);
  return n < 1e-4 ? b : ([v[0] / n, v[1] / n, v[2] / n] as const);
};

const POINTS = ["pelvis", "handL", "handR", "footL", "footR"] as const;
const ANGLES = ["pelvisRot", "chestRot", "headRot"] as const;
const DIRECTIONS = [
  "handDirL",
  "handDirR",
  "palmL",
  "palmR",
  "elbowL",
  "elbowR",
  "kneeL",
  "kneeR",
] as const;

/** Blends two goal poses; `k` = 0 is all `a`, 1 is all `b`. */
export const blendPoses = (a: BodyPose, b: BodyPose, k: number): BodyPose => {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out = { ...b, ...mixSwing(a, b, k) };
  for (const key of ["pelvis", "footL", "footR"] as const) out[key] = mixTuple(a[key], b[key], k);
  for (const key of ANGLES) out[key] = mixAngles(a[key], b[key], k);
  for (const key of ["kneeL", "kneeR"] as const) out[key] = mixDirection(a[key], b[key], k);
  out.footRotL = mixAngles(a.footRotL, b.footRotL, k);
  out.footRotR = mixAngles(a.footRotR, b.footRotR, k);
  out.footLoose = mixLoose(a, b, k);
  out.fingers = mixFingers(a, b, k);
  out.gripL = mix(a.gripL, b.gripL, k);
  out.gripR = mix(a.gripR, b.gripR, k);
  if (a.inGlove || b.inGlove) out.inGlove = mix(a.inGlove ?? 0, b.inGlove ?? 0, k);
  return blendArms({ a, b, body: out }, k);
};

/** The solver already chose the arm path. Running the reach planner between
 * adjacent samples would move the elbow out and back at every frame boundary. */
export const sampleFall = (a: BodyPose, b: BodyPose, k: number): BodyPose => {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out = { ...a };
  for (const key of POINTS) out[key] = mixTuple(a[key], b[key], k);
  for (const key of ANGLES)
    out[key] = toYawPitchRoll(slerp(fromYawPitchRoll(a[key]), fromYawPitchRoll(b[key]), k));
  for (const key of DIRECTIONS) out[key] = mixDirection(a[key], b[key], k);
  return out;
};

/** Turns a pose about the origin and then shifts it over the ground. */
export const movePose = (pose: BodyPose, x: number, z: number, yaw: number): BodyPose => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const spin = (v: Vec3): Vec3 => [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s];
  const out = { ...pose };
  for (const key of POINTS) {
    const p = spin(pose[key]);
    out[key] = [p[0] + x, p[1], p[2] + z];
  }
  for (const key of DIRECTIONS) out[key] = spin(pose[key]);
  const [pelvisYaw, pitch, roll] = pose.pelvisRot;
  out.pelvisRot = [pelvisYaw + yaw, pitch, roll];
  out.footRotL = [pose.footRotL[0] + yaw, pose.footRotL[1]];
  out.footRotR = [pose.footRotR[0] + yaw, pose.footRotR[1]];
  out.batDir = pose.batDir && spin(pose.batDir);
  return out;
};

/** Metres that somebody who rolls over comes up off the ground, and that a hand stays above it. */
const [ROLLS_ON, ON_GROUND] = [0.1, 0.05];
/**
 * From one pose on the ground to another by rolling over. Arms and legs go round with his hips, not
 * straight through him to where they end up.
 */
export const rollOver = (a: BodyPose, b: BodyPose, k: number): BodyPose => {
  const [from, to] = [fromYawPitchRoll(a.pelvisRot), fromYawPitchRoll(b.pelvisRot)];
  const turn = slerp(from, to, k);
  const [x, y, z] = mixTuple(a.pelvis, b.pelvis, k);
  const pelvis: Vec3 = [x, y + ROLLS_ON * Math.sin(Math.PI * k), z];
  const out = { ...blendPoses(a, b, k), pelvis, pelvisRot: toYawPitchRoll(turn) };
  for (const key of ["handL", "handR", "footL", "footR"] as const) {
    const [p, q] = [
      rotate(conjugate(from), sub(a[key], a.pelvis)),
      rotate(conjugate(to), sub(b[key], b.pelvis)),
    ];
    const at = add(pelvis, rotate(turn, mixTuple(p, q, k)));
    out[key] = [at[0], Math.max(at[1], Math.min(ON_GROUND, a[key][1], b[key][1])), at[2]];
  }
  for (const key of DIRECTIONS) {
    const [p, q] = [rotate(conjugate(from), a[key]), rotate(conjugate(to), b[key])];
    out[key] = rotate(turn, mixDirection(p, q, k));
  }
  const [first, last, torso] = [a, b, out].map((pose) => solveTorso(pose, REST_SKELETON));
  for (const side of SIDES) {
    const wrist = side === "l" ? out.handL : out.handR;
    const elbow = side === "l" ? "elbowL" : "elbowR";
    const angle = (pose: BodyPose, body: typeof torso) => {
      const hand = side === "l" ? pose.handL : pose.handR;
      const start = shoulderOf(body, side, hand);
      const arm = solveJoint(start, hand, pose[elbow], UPPER_ARM, FOREARM);
      return bendAngle(start, arm);
    };
    const shoulder = shoulderOf(torso, side, wrist);
    out[elbow] = supportElbow(
      shoulder,
      solveJoint(shoulder, wrist, out[elbow], UPPER_ARM, FOREARM),
      mix(angle(a, first), angle(b, last), k),
    );
  }
  return out;
};
