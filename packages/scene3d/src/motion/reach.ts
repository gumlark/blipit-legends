import type { Vec3 } from "../field/geometry";
import { FOREARM, UPPER_ARM } from "./arms";
import { shoulderOf } from "./frame";
import {
  BALL_HEIGHT,
  BALL_IN_FINGERS,
  boneOffset,
  FOOT_LENGTH,
  GLOVE_POCKET,
  handPoint,
  LEG_REACH,
  REST_SKELETON,
  type Side,
} from "./skeleton";
import { footTurn, MAX_FOLD, solveJoint, solveTorso } from "./solver";
import type { BodyPose, Quat } from "./types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  cross,
  DEG,
  dot,
  fraction,
  fromBasis,
  fromYawPitchRoll,
  length,
  lerp,
  multiply,
  normalize,
  perpendicular,
  reject,
  rotate,
  scale,
  sub,
} from "./vec";

const ARM_LIMIT = 0.535;
/** As far as an arm goes with the elbow all but straight. */
const ARM_STRAIGHT = (UPPER_ARM + FOREARM) * 0.995;
/** From hip to ankle with the knee bent as far as it goes, metres. */
const LEG_FOLDED = LEG_REACH * MAX_FOLD * 1.02;
/** How far a wrist bends any way, and how far a forearm turns either way from thumb-up. */
const WRIST_BENDS = 65 * DEG;
const FOREARM_TURNS = 95 * DEG;

const handOf = (pose: BodyPose, side: Side) =>
  side === "l"
    ? { wrist: pose.handL, dir: pose.handDirL, palm: pose.palmL }
    : { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR };

/** How a hand is turned: x across it, y out of the palm, z toward the fingertips. */
export const handFrame = ({ dir, palm }: { dir: Vec3; palm: Vec3 }): Quat => {
  const ahead = normalize(dir, [0, 0, 1]);
  const out = normalize(reject(palm, ahead));
  return fromBasis(cross(out, ahead), out, ahead);
};

const withHand = (
  pose: BodyPose,
  side: Side,
  { wrist, dir, palm }: { wrist: Vec3; dir: Vec3; palm: Vec3 },
): BodyPose =>
  side === "l"
    ? { ...pose, handL: wrist, handDirL: dir, palmL: palm }
    : { ...pose, handR: wrist, handDirR: dir, palmR: palm };

/** Center of a ball held by the glove or the bare hand. `throws` is the player's throwing side. */
export const ballPoint = (
  pose: BodyPose,
  held: "glove" | "throwing",
  throws: "L" | "R" = "R",
): Vec3 => {
  const side: Side = (held === "glove") === (throws === "R") ? "l" : "r";
  return handPoint(side, handOf(pose, side), held === "glove" ? GLOVE_POCKET : BALL_IN_FINGERS);
};

/** Fingertips-side center of a hand, for touching a base. */
export const palmPoint = (pose: BodyPose, side: Side): Vec3 =>
  handPoint(side, handOf(pose, side), { along: 0.13, out: 0.02 });

/** Under the ball of a foot. */
export const solePoint = (pose: BodyPose, side: Side): Vec3 => {
  const ankle = side === "l" ? pose.footL : pose.footR;
  const offset = boneOffset(REST_SKELETON, `ball_${side}`);
  const ball = add(ankle, rotate(footTurn(pose, side, REST_SKELETON), [0, offset[1], FOOT_LENGTH]));
  return [ball[0], ball[1] - BALL_HEIGHT, ball[2]];
};

const LEGS: readonly Side[] = ["l", "r"];

/** Farthest the pelvis can move by `shift` with the planted legs still able to reach. */
const legsAllow = (pose: BodyPose, shift: Vec3, planted = LEGS): Vec3 => {
  const rotation = fromYawPitchRoll(pose.pelvisRot);
  const fits = (k: number): boolean =>
    planted.every((side) => {
      const hip = add(
        addScaled(pose.pelvis, shift, k),
        rotate(rotation, boneOffset(REST_SKELETON, `thigh_${side}`)),
      );
      const ankle = side === "l" ? pose.footL : pose.footR;
      const before = add(pose.pelvis, rotate(rotation, boneOffset(REST_SKELETON, `thigh_${side}`)));
      return length(sub(ankle, hip)) <= Math.max(LEG_REACH * 0.99, length(sub(ankle, before)));
    });
  if (fits(1)) return shift;
  // Halved down to it: a coarser search would have the hips jump from one step to the next.
  let [k, step] = [0, 0.5];
  for (let i = 0; i < 9; i += 1, step /= 2) if (fits(k + step)) k += step;
  return scale(shift, k);
};

/**
 * How far down of `shift` the hips can go: a leg folds only so far, and lower than that they would
 * push its foot into the ground.
 */
const foldsAllow = (pose: BodyPose, shift: Vec3, planted = LEGS): Vec3 => {
  if (shift[1] >= 0) return shift;
  const rotation = fromYawPitchRoll(pose.pelvisRot);
  const legs = planted.map((side) => {
    const socket = rotate(rotation, boneOffset(REST_SKELETON, `thigh_${side}`));
    const hip = add(pose.pelvis, socket);
    const ankle = side === "l" ? pose.footL : pose.footR;
    const least = Math.min(LEG_FOLDED, length(sub(hip, ankle)));
    // Straight above where the ankle is, the hip can come down to where the leg is folded.
    const [x, y, z] = sub(add(hip, shift), ankle);
    return Math.sqrt(Math.max(0, least * least - x * x - z * z)) - y;
  });
  return [shift[0], Math.min(0, shift[1] + Math.max(0, ...legs)), shift[2]];
};

interface WristAngles {
  forearm: Vec3;
  /** Between the forearm and the hand. */
  bend: number;
  /** Of the forearm, from thumb-up. */
  turn: number;
}

const wristOf = (pose: BodyPose, side: Side): WristAngles => {
  const { wrist, dir, palm } = handOf(pose, side);
  const shoulder = shoulderOf(solveTorso(pose, REST_SKELETON), side, wrist);
  const pole = side === "l" ? pose.elbowL : pose.elbowR;
  const { joint, bend: elbow } = solveJoint(shoulder, wrist, pole, UPPER_ARM, FOREARM);
  const forearm = normalize(sub(wrist, joint));
  const neutral = normalize(reject(scale(elbow, -1), forearm), perpendicular(forearm));
  const straight = rotate(
    axisAngle(
      normalize(cross(dir, forearm), perpendicular(forearm)),
      Math.acos(clamp(dot(dir, forearm), -1, 1)),
    ),
    palm,
  );
  const thumb = scale(cross(straight, forearm), side === "l" ? 1 : -1);
  return {
    forearm,
    bend: Math.acos(clamp(dot(dir, forearm), -1, 1)),
    turn: Math.atan2(dot(cross(neutral, thumb), forearm), dot(neutral, thumb)),
  };
};

/**
 * The hand keeps facing the way it did as the arm goes somewhere else, but no farther than a wrist
 * and a forearm go; past that it turns along with the arm.
 */
const easeWrist = (
  pose: BodyPose,
  side: Side,
  authored: WristAngles,
): { dir: Vec3; palm: Vec3 } => {
  const wanted = handOf(pose, side);
  const { forearm, bend, turn } = wristOf(pose, side);
  // Counted on from the turn it had, so that going past half a circle does not flip it over.
  const swung = turn - authored.turn;
  const on = authored.turn + Math.atan2(Math.sin(swung), Math.cos(swung));
  const most = Math.max(FOREARM_TURNS, Math.abs(authored.turn));
  const twist = axisAngle(forearm, clamp(on, -most, most) - on);
  const [dir, palm] = [rotate(twist, wanted.dir), rotate(twist, wanted.palm)];
  const over = bend - Math.max(WRIST_BENDS, authored.bend);
  if (over <= 0) return { dir, palm };
  const back = axisAngle(normalize(cross(dir, forearm), perpendicular(forearm)), over);
  return { dir: rotate(back, dir), palm: rotate(back, palm) };
};

/**
 * Leans, steps the hips over and sinks until the arm on this side is long enough for where its
 * hand is wanted. `both` hands stay put when they hold one bat. `limit` is how far the arm may go,
 * and `planted` says which feet hold the hips back.
 */
export const leanInto = (
  pose: BodyPose,
  side: Side,
  {
    both = false,
    limit = ARM_LIMIT,
    planted = LEGS,
  }: { both?: boolean; limit?: number; planted?: readonly Side[] } = {},
): BodyPose => {
  const wrist = side === "l" ? pose.handL : pose.handR;
  let next = pose;
  for (let i = 0; i < 4; i += 1) {
    const shoulder = shoulderOf(solveTorso(next, REST_SKELETON), side, wrist);
    const line = sub(wrist, shoulder);
    const short = length(line) - limit;
    if (short <= 0.001) break;
    const pull = scale(normalize(line), short);
    const wanted: Vec3 = [pull[0], clamp(pull[1], -0.25, 0.12), pull[2]];
    const shift = foldsAllow(next, legsAllow(next, wanted, planted), planted);
    const [yaw, pitch, roll] = next.chestRot;
    const bend = clamp(-pull[1] * 0.9 + Math.hypot(pull[0], pull[2]) * 0.4, -0.12, 0.2);
    next = {
      ...next,
      pelvis: add(next.pelvis, shift),
      chestRot: [yaw, clamp(pitch + bend, -0.5, 0.9), roll],
    };
    // Everything that rides on the trunk moves with it; the reaching hand stays on the ball.
    if (both) continue;
    next =
      side === "l"
        ? { ...next, handR: add(next.handR, shift) }
        : { ...next, handL: add(next.handL, shift) };
  }
  return next;
};

/** Brings a held-ball point to `target` with the arm alone, however far away that is. */
const aimHand = (
  pose: BodyPose,
  held: "glove" | "throwing",
  target: Vec3,
  { side, weight, throws }: { side: Side; weight: number; throws: "L" | "R" },
): BodyPose => {
  const hold = held === "glove" ? GLOVE_POCKET : BALL_IN_FINGERS;
  const before = handOf(pose, side);
  const point = ballPoint(pose, held, throws);
  const goal = addScaled(point, sub(target, point), clamp(weight, 0, 1));
  const authored = wristOf(pose, side);
  const wristFor = (hand: { dir: Vec3; palm: Vec3 }): Vec3 =>
    add(goal, sub(before.wrist, handPoint(side, { ...before, ...hand }, hold)));
  // Begun from where the ball is: a wrist close to the body has the forearm swing round with it.
  const shoulderNow = shoulderOf(solveTorso(pose, REST_SKELETON), side, goal);
  let wrist = addScaled(goal, normalize(sub(shoulderNow, goal)), hold.along);
  let eased: { dir: Vec3; palm: Vec3 } = before;
  // Half way each time: in full steps the wrist can swing between two answers, a hand's width apart.
  for (let i = 0; i < 8; i += 1) {
    const next = easeWrist(withHand(pose, side, { ...eased, wrist }), side, authored);
    const dir = normalize(add(eased.dir, next.dir), next.dir);
    eased = { dir, palm: normalize(reject(add(eased.palm, next.palm), dir), next.palm) };
    wrist = wristFor(eased);
  }
  return withHand(pose, side, { ...eased, wrist });
};

/**
 * Bring a held-ball point to `target`. The arm does what it can; what it cannot reach, the
 * trunk and legs make up by leaning, stepping the hips over and sinking.
 */
export const applyReach = (
  pose: BodyPose,
  held: "glove" | "throwing",
  target: Vec3,
  weight: number,
  throws: "L" | "R" = "R",
): BodyPose => {
  if (weight <= 0) return pose;
  const side: Side = (held === "glove") === (throws === "R") ? "l" : "r";
  const { wrist } = handOf(pose, side);
  const aimed = aimHand(pose, held, target, { side, weight, throws });
  // A hand that was already held out farther than the arm goes comes in with the reach, not at once.
  const out = length(sub(wrist, shoulderOf(solveTorso(pose, REST_SKELETON), side, wrist)));
  const limit = lerp(Math.max(ARM_LIMIT, out), ARM_LIMIT, clamp(weight, 0, 1));
  return leanInto(aimed, side, { limit });
};

/** What the body does so that the arm is long enough: where the hips go, and how far the trunk bends. */
export interface Lean {
  shift: Vec3;
  bend: number;
}

const throwingSide = (throws: "L" | "R"): Side => (throws === "R" ? "r" : "l");

const ELBOWS = { l: "elbowL", r: "elbowR" } as const;

interface Leaning {
  lean: Lean;
  /** How much of the lean there is by now. */
  share: number;
  throws: "L" | "R";
}

const leanOut = (pose: BodyPose, { lean, share, throws }: Leaning): BodyPose => {
  const [glove, back]: ["handL" | "handR", "footL" | "footR"] =
    throws === "R" ? ["handL", "footR"] : ["handR", "footL"];
  const shift = scale(lean.shift, share);
  const [yaw, pitch, roll] = pose.chestRot;
  return {
    ...pose,
    pelvis: add(pose.pelvis, shift),
    chestRot: [yaw, pitch + lean.bend * share, roll],
    [glove]: add(pose[glove], shift),
    // Dragged along, and never into the dirt.
    [back]: add(pose[back], [shift[0], Math.max(0, shift[1]), shift[2]]),
  };
};

/** From the throwing shoulder of somebody who leans that much to a point, or to the ball he holds. */
export const reachOut = (pose: BodyPose, leaning: Leaning, to?: Vec3): Vec3 => {
  const point = ballPoint(pose, "throwing", leaning.throws);
  const torso = solveTorso(leanOut(pose, leaning), REST_SKELETON);
  return sub(to ?? point, shoulderOf(torso, throwingSide(leaning.throws), point));
};

/** The arm swung over as one to hold the ball at `arm`, even where it isn't long enough for that. */
const swingArm = (pose: BodyPose, arm: Vec3 | null, leaning: Leaning): BodyPose => {
  const side = throwingSide(leaning.throws);
  const leaned = leanOut(pose, leaning);
  const before = handOf(pose, side);
  const point = ballPoint(pose, "throwing", leaning.throws);
  const was = sub(point, shoulderOf(solveTorso(pose, REST_SKELETON), side, point));
  const from = shoulderOf(solveTorso(leaned, REST_SKELETON), side, point);
  const now = arm ?? sub(point, from);
  const swing = axisAngle(
    normalize(cross(was, now), perpendicular(was)),
    Math.acos(clamp(dot(normalize(was), normalize(now)), -1, 1)),
  );
  const hand = {
    wrist: add(add(from, now), rotate(swing, sub(before.wrist, point))),
    dir: rotate(swing, before.dir),
    palm: rotate(swing, before.palm),
  };
  const elbow = rotate(swing, pose[ELBOWS[side]]);
  return { ...withHand(leaned, side, hand), [ELBOWS[side]]: elbow };
};

/**
 * Has the throwing arm hold the ball at `arm` from its shoulder, or where it is without one, with so
 * much of a lean that is known beforehand: hips that followed a hand as fast as a pitch would be
 * pulled along just as fast. The arm swings over as one, hand and elbow with it, as there is no
 * telling a wrist held back from one that flips round.
 */
export const throwThrough = (pose: BodyPose, arm: Vec3 | null, leaning: Leaning): BodyPose => {
  const side = throwingSide(leaning.throws);
  const swung = swingArm(pose, arm, leaning);
  // Once the ball is gone, the hand goes no farther than the arm lets it.
  const hand = handOf(swung, side);
  const shoulder = shoulderOf(solveTorso(swung, REST_SKELETON), side, hand.wrist);
  const line = sub(hand.wrist, shoulder);
  const wrist = addScaled(shoulder, normalize(line), Math.min(length(line), ARM_STRAIGHT));
  return withHand(swung, side, { ...hand, wrist });
};

/** Leaning brings the shoulder nearer, which turns the hand a little, and so on. */
const LEANS_AGAIN = 4;

/**
 * What the body has to do for the throwing hand to let go of a ball at `target`. Only the front
 * foot stands by then: the hips have pulled the back one off the rubber.
 */
export const leanFor = (pose: BodyPose, target: Vec3, throws: "L" | "R" = "R"): Lean => {
  const side = throwingSide(throws);
  const planted: readonly Side[] = [side === "r" ? "l" : "r"];
  let lean: Lean = { shift: [0, 0, 0], bend: 0 };
  for (let i = 0; i < LEANS_AGAIN; i += 1) {
    const leaning = { lean, share: 1, throws };
    const swung = swingArm(pose, reachOut(pose, leaning, target), leaning);
    const leaned = leanInto(swung, side, { planted });
    lean = {
      shift: sub(leaned.pelvis, pose.pelvis),
      bend: leaned.chestRot[1] - pose.chestRot[1],
    };
  }
  return lean;
};

/** Turns the throwing hand round the ball in it, by a turn in the hand's own frame (`handFrame`). */
export const turnRoundBall = (
  pose: BodyPose,
  turn: Quat,
  weight: number,
  throws: "L" | "R" = "R",
): BodyPose => {
  if (weight <= 0) return pose;
  const side = throwingSide(throws);
  const before = handOf(pose, side);
  const turned = multiply(handFrame(before), fraction(turn, clamp(weight, 0, 1)));
  const hand = {
    wrist: before.wrist,
    dir: rotate(turned, [0, 0, 1]),
    palm: rotate(turned, [0, 1, 0]),
  };
  const moved = sub(
    handPoint(side, before, BALL_IN_FINGERS),
    handPoint(side, hand, BALL_IN_FINGERS),
  );
  return withHand(pose, side, { ...hand, wrist: add(hand.wrist, moved) });
};

/** What a degree of turning is worth: the long way round only pays when it brings a lot more. */
const TURN_COSTS = 0.4;

/** Radians that a forearm turned by `turn` still has from here to `by`, within what an arm does. */
const withinArm = (turn: number, by: number): number => {
  const most = Math.max(FOREARM_TURNS, Math.abs(turn));
  return clamp(turn + by, -most, most) - turn;
};

/**
 * Radians by which the forearm has to turn for the pocket of the glove to look toward where the ball
 * comes from, as far as a forearm goes. Work it out once, for the moment of the catch: which way
 * round is shorter can change from one picture to the next.
 */
export const turnToOpen = (pose: BodyPose, toward: Vec3, throws: "L" | "R" = "R"): number => {
  const side: Side = throws === "R" ? "l" : "r";
  const { dir, palm } = handOf(pose, side);
  const wanted = reject(normalize(toward), dir);
  // With the fingers at the ball, no turn of the forearm shows it the pocket.
  const share = clamp((length(wanted) - 0.2) / 0.3, 0, 1);
  if (share <= 0) return 0;
  const facing = normalize(wanted);
  const { turn } = wristOf(pose, side);
  const needed = Math.atan2(dot(cross(palm, facing), dir), dot(palm, facing));
  const other = needed - Math.sign(needed) * 2 * Math.PI;
  const [near, far] = [needed, other].map((by) => {
    const goes = withinArm(turn, by);
    return { goes, cost: Math.abs(by - goes) + TURN_COSTS * Math.abs(goes) };
  });
  return share * (far.cost < near.cost ? far.goes : near.goes);
};

/** Turns the forearm of the glove by that much. The ball stays where it is in the glove. */
export const openBy = (
  pose: BodyPose,
  turned: number,
  weight: number,
  throws: "L" | "R" = "R",
): BodyPose => {
  if (weight <= 0 || !turned) return pose;
  const side: Side = throws === "R" ? "l" : "r";
  const { wrist, dir, palm } = handOf(pose, side);
  const twist = axisAngle(dir, turned * clamp(weight, 0, 1));
  const held = handPoint(side, { wrist, dir, palm }, GLOVE_POCKET);
  const hand = { wrist, dir, palm: rotate(twist, palm) };
  const moved = sub(held, handPoint(side, hand, GLOVE_POCKET));
  return withHand(pose, side, { ...hand, wrist: add(wrist, moved) });
};
