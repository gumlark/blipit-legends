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
  conjugate,
  cross,
  DEG,
  dot,
  fraction,
  fromBasis,
  fromYawPitchRoll,
  length,
  lerp,
  mix,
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
/** How far a gloved hand is bent without looking forced: elbow and forearm turn it from there on. */
const WRIST_EASY = 30 * DEG;
/** How far one is bent back at most while it holds on to a ball that came hard. */
const WRIST_FAR = 50 * DEG;
/** A glove at the ground has its fingers down and its pocket open to the ball: a wrist bends farther for that. */
const offTheGround = (wrist: Vec3): number => 15 * DEG * clamp((0.65 - wrist[1]) / 0.25, 0, 1);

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

/** Farthest the pelvis can move by `shift` with both planted legs still able to reach. */
export const legsAllow = (pose: BodyPose, shift: Vec3): Vec3 => {
  const rotation = fromYawPitchRoll(pose.pelvisRot);
  const fits = (k: number): boolean =>
    (["l", "r"] as const).every((side) => {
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
const foldsAllow = (pose: BodyPose, shift: Vec3): Vec3 => {
  if (shift[1] >= 0) return shift;
  const rotation = fromYawPitchRoll(pose.pelvisRot);
  const legs = (["l", "r"] as const).map((side) => {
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

/** `torso` is the trunk of `pose`, for whoever has it already. */
export const wristOf = (
  pose: BodyPose,
  side: Side,
  torso = solveTorso(pose, REST_SKELETON),
): WristAngles => {
  const { wrist, dir, palm } = handOf(pose, side);
  const shoulder = shoulderOf(torso, side, wrist);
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

/** How far the wrist of the gloved hand is bent, in radians. */
export const gloveBend = (pose: BodyPose, throws: "L" | "R" = "R"): number =>
  wristOf(pose, throws === "R" ? "l" : "r").bend;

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
 * hand is wanted. `both` hands stay put when they hold one bat. `limit` is how far the arm may go.
 */
export const leanInto = (
  pose: BodyPose,
  side: Side,
  { both = false, limit = ARM_LIMIT }: { both?: boolean; limit?: number } = {},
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
    const shift = foldsAllow(next, legsAllow(next, wanted));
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

/** Which way a hand points and its palm looks. */
export interface Facing {
  dir: Vec3;
  palm: Vec3;
}

const basisOf = ({ dir, palm }: Facing): Quat => {
  const up = normalize(reject(palm, dir), perpendicular(dir));
  return fromBasis(cross(up, dir), up, dir);
};

/**
 * How the hand turns, as seen from itself, to hold a ball at `target`. Work it out once, for the
 * moment it gets there: from one picture to the next the arm can find another answer.
 */
export const turnToReach = (
  pose: BodyPose,
  held: "glove" | "throwing",
  target: Vec3,
  throws: "L" | "R" = "R",
): Quat => {
  const side: Side = (held === "glove") === (throws === "R") ? "l" : "r";
  const there = applyReach(pose, held, target, 1, throws);
  return multiply(conjugate(basisOf(handOf(pose, side))), basisOf(handOf(there, side)));
};

/** Which way a hand looks that has gone that share of each of these turns. */
export const facingAfter = (
  pose: BodyPose,
  held: "glove" | "throwing",
  turns: readonly { turn: Quat; share: number }[],
  throws: "L" | "R" = "R",
): Facing => {
  const side: Side = (held === "glove") === (throws === "R") ? "l" : "r";
  const turned = turns.reduce(
    (basis, { turn, share }) => multiply(basis, fraction(turn, share)),
    basisOf(handOf(pose, side)),
  );
  return { dir: rotate(turned, [0, 0, 1]), palm: rotate(turned, [0, 1, 0]) };
};

/**
 * Bring a held-ball point to `target`. The arm does what it can; what it cannot reach, the
 * trunk and legs make up by leaning, stepping the hips over and sinking. `facing` is for a hand
 * whose turn is known already.
 */
export const applyReach = (
  pose: BodyPose,
  held: "glove" | "throwing",
  target: Vec3,
  weight: number,
  throws: "L" | "R" = "R",
  facing?: Facing,
): BodyPose => {
  if (weight <= 0) return pose;
  const side: Side = (held === "glove") === (throws === "R") ? "l" : "r";
  const hold = held === "glove" ? GLOVE_POCKET : BALL_IN_FINGERS;
  const before = handOf(pose, side);
  const point = ballPoint(pose, held, throws);
  const goal = addScaled(point, sub(target, point), clamp(weight, 0, 1));
  const authored = wristOf(pose, side);
  const wristFor = (hand: { dir: Vec3; palm: Vec3 }): Vec3 =>
    add(goal, sub(before.wrist, handPoint(side, { ...before, ...hand }, hold)));
  // Begun from where the ball is: a wrist close to the body has the forearm swing round with it.
  const torso = solveTorso(pose, REST_SKELETON);
  const shoulderNow = shoulderOf(torso, side, goal);
  let wrist = addScaled(goal, normalize(sub(shoulderNow, goal)), hold.along);
  let eased: Facing = facing ?? before;
  if (facing) {
    wrist = wristFor(facing);
    // Carry the glove in front of the shoulder on its way back from a
    // sideways catch. A straight line can put the wrist inside the elbow.
    if (held === "glove" && weight < 1) {
      const ahead = rotate(torso.chest, [0, 0, 1]);
      const room = ELBOW_ROOM - dot(sub(wrist, shoulderNow), ahead);
      if (room > 0) wrist = addScaled(wrist, ahead, room * 4 * weight * (1 - weight));
    }
  }
  // Half way each time: in full steps the wrist can swing between two answers, a hand's width apart.
  for (let i = facing ? 8 : 0; i < 8; i += 1) {
    const next = easeWrist(withHand(pose, side, { ...eased, wrist }), side, authored);
    const dir = normalize(add(eased.dir, next.dir), next.dir);
    eased = { dir, palm: normalize(reject(add(eased.palm, next.palm), dir), next.palm) };
    wrist = wristFor(eased);
  }
  // A hand that was already held out farther than the arm goes comes in with the reach, not at once.
  const out = length(sub(before.wrist, shoulderOf(torso, side, before.wrist)));
  const limit = lerp(Math.max(ARM_LIMIT, out), ARM_LIMIT, clamp(weight, 0, 1));
  return leanInto(withHand(pose, side, { ...eased, wrist }), side, { limit });
};

/**
 * Straightens a gloved wrist that is bent farther than one goes. The glove turns round the ball in
 * its pocket, so the ball stays where it is and the arm comes in line behind it.
 */
export const easeGlove = (pose: BodyPose, weight: number, throws: "L" | "R" = "R"): BodyPose => {
  const side: Side = throws === "R" ? "l" : "r";
  const before = handOf(pose, side);
  const far = WRIST_FAR + offTheGround(before.wrist);
  if (weight <= 0 || wristOf(pose, side).bend <= far) return pose;
  const ball = handPoint(side, before, GLOVE_POCKET);
  const torso = solveTorso(pose, REST_SKELETON);
  let next = pose;
  // Half way each time, since the forearm swings along with the wrist.
  for (let i = 0; i < 8; i += 1) {
    const { dir, palm } = handOf(next, side);
    const { forearm, bend } = wristOf(next, side, torso);
    const over = bend - far;
    if (over <= 0) break;
    const back = axisAngle(normalize(cross(dir, forearm), perpendicular(forearm)), over / 2);
    const hand = { wrist: before.wrist, dir: rotate(back, dir), palm: rotate(back, palm) };
    const moved = sub(ball, handPoint(side, hand, GLOVE_POCKET));
    next = withHand(pose, side, { ...hand, wrist: add(hand.wrist, moved) });
  }
  const eased = handOf(next, side);
  const share = clamp(weight, 0, 1);
  return withHand(pose, side, {
    wrist: mix(before.wrist, eased.wrist, share),
    dir: normalize(mix(before.dir, eased.dir, share), eased.dir),
    palm: normalize(mix(before.palm, eased.palm, share), eased.palm),
  });
};

/** What the body does for a throw: where the hips go, and how far the trunk bends and tips aside. */
export interface Lean {
  shift: Vec3;
  bend: number;
  tips: number;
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
    chestRot: [yaw, pitch + lean.bend * share, roll + lean.tips * share],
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

/** Between the shoulder and the wrist at the release, metres; the elbow ends up bent 20 to 50 degrees. */
const LETS_GO_AT = [0.5, 0.534] as const;
/**
 * How much of the ball's speed the arm may bring by getting longer. An elbow that is almost straight
 * lengthens it slowly, so nearly all of the speed has to come from swinging it.
 */
const LENGTHENS = 0.45;
/** Radians from upright that a trunk goes before it gets hard. */
const BENT_OVER = 0.75;
/** What each part of a lean costs: hips across, up and out, a metre; bend and tip, a radian. */
const COSTS = [0.45, 0.5, 0.2, 0.3, 0.3];
const ROUNDS = 16;
const NUDGE = 1e-4;

/** The step that brings `off` closest to nothing, given what each part does to it. */
const bestStep = (parts: readonly (readonly number[])[], off: readonly number[]): number[] => {
  const sum = (a: readonly number[], b: readonly number[]) =>
    a.reduce((total, v, i) => total + v * b[i], 0);
  // The costs are among the parts, so that there is always one answer. Gauss, without exchanges.
  const rows = parts.map((part) => [...parts.map((other) => sum(part, other)), -sum(part, off)]);
  for (const [i, row] of rows.entries())
    for (const [n, other] of rows.entries()) {
      if (n === i) continue;
      const share = other[i] / row[i];
      for (let k = i; k < other.length; k += 1) other[k] -= share * row[k];
    }
  return rows.map((row, i) => row[row.length - 1] / row[i]);
};

/**
 * What the body has to do for the throwing hand to let go of a ball at `target` that leaves toward
 * `way`: the arm long enough, and square enough to the throw. Only the front foot stands by then:
 * the hips have pulled the back one off the rubber. Always worked out from no lean at all, a few
 * rounds of least squares, so that nearly the same pitch gets nearly the same lean.
 */
export const leanFor = (pose: BodyPose, target: Vec3, way: Vec3, throws: "L" | "R" = "R"): Lean => {
  const side = throwingSide(throws);
  const front: Side = side === "r" ? "l" : "r";
  const ankle = front === "l" ? pose.footL : pose.footR;
  const socket = rotate(
    fromYawPitchRoll(pose.pelvisRot),
    boneOffset(REST_SKELETON, `thigh_${front}`),
  );
  const leanOf = ([x, y, z, bend, tips]: readonly number[]): Lean => ({
    shift: [x, y, z],
    bend,
    tips,
  });
  const over = (v: number, most: number): number => Math.max(0, v - most);
  /** Everything that is wrong with a lean, each in its own measure. */
  const wrongs = (tried: readonly number[]): number[] => {
    const leaning = { lean: leanOf(tried), share: 1, throws };
    const swung = swingArm(pose, reachOut(pose, leaning, target), leaning);
    const { wrist } = handOf(swung, side);
    const torso = solveTorso(swung, REST_SKELETON);
    const shoulder = shoulderOf(torso, side, wrist);
    const arm = length(sub(wrist, shoulder));
    const neck = add(torso.chestOrigin, rotate(torso.chest, boneOffset(REST_SKELETON, "neck_01")));
    const up = normalize(sub(neck, swung.pelvis));
    return [
      60 * over(arm, LETS_GO_AT[1]),
      3 * over(LETS_GO_AT[0], arm),
      0.4 * over(dot(normalize(sub(target, shoulder)), way), LENGTHENS),
      20 * over(length(sub(add(swung.pelvis, socket), ankle)), LEG_REACH * 0.99),
      1.5 * over(Math.acos(clamp(up[1], -1, 1)), BENT_OVER),
      ...tried.map((v, i) => COSTS[i] * v),
    ];
  };
  const amount = (off: readonly number[]) => off.reduce((sum, v) => sum + v * v, 0);
  let lean = COSTS.map(() => 0);
  let off = wrongs(lean);
  for (let round = 0; round < ROUNDS; round += 1) {
    const parts = lean.map((_, i) =>
      wrongs(lean.map((v, n) => (n === i ? v + NUDGE : v))).map((v, k) => (v - off[k]) / NUDGE),
    );
    const step = bestStep(parts, off);
    // Not all the way at once: what is far off now looks different from nearer by.
    let most = Math.min(1, 0.2 / Math.max(...step.map(Math.abs), 1e-9));
    const before = amount(off);
    for (let tries = 0; tries < 5; tries += 1, most /= 2) {
      const next = lean.map((v, i) => v + step[i] * most);
      const left = wrongs(next);
      if (amount(left) >= before) continue;
      [lean, off] = [next, left];
      break;
    }
    if (before - amount(off) < 1e-7) break;
  }
  return leanOf(lean);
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

/** How a gloved arm turns to show a ball the pocket, in radians. */
export interface Opening {
  /** Of the elbow round the line from shoulder to wrist: up for a backhand. */
  elbow: number;
  /** Of the forearm. */
  turn: number;
  /** Of the wrist after that: forward, or back when below zero. */
  bend: number;
  /** For a ball that jumps out of it: the glove has to be open just so. */
  exact?: true;
}

/** A pocket this close to square on is as good as square on. */
const SQUARE = 15 * DEG;
/** What a degree of turning is worth: a long way round only pays when it brings a lot more. */
const TURN_COSTS = 0.15;
/** What a degree beyond what a wrist or a forearm does is worth. */
const STRAIN_COSTS = 4;
/** What a degree beyond an easy bend of the wrist is worth. */
const BEND_COSTS = 0.7;
/** Nearer to the shoulder than this, metres, a wrist has no room for the elbow. */
const ELBOW_ROOM = 0.3;

const withElbow = (pose: BodyPose, side: Side, elbow: Vec3): BodyPose =>
  side === "l" ? { ...pose, elbowL: elbow } : { ...pose, elbowR: elbow };

/** The arm turned by that much, with the ball where it is in the glove. */
const opened = (
  pose: BodyPose,
  side: Side,
  { elbow, turn, bend }: Opening,
  torso = solveTorso(pose, REST_SKELETON),
): BodyPose => {
  const { wrist, dir, palm } = handOf(pose, side);
  const twist = axisAngle(dir, turn);
  const across = cross(dir, rotate(twist, palm));
  const fold = axisAngle(across, bend);
  const hand = { wrist, dir: rotate(fold, dir), palm: rotate(fold, rotate(twist, palm)) };
  const held = handPoint(side, { wrist, dir, palm }, GLOVE_POCKET);
  const moved = sub(held, handPoint(side, hand, GLOVE_POCKET));
  const next = withHand(pose, side, { ...hand, wrist: add(wrist, moved) });
  if (!elbow) return next;
  const shoulder = shoulderOf(torso, side, wrist);
  const swing = axisAngle(normalize(sub(wrist, shoulder), dir), elbow);
  return withElbow(next, side, rotate(swing, side === "l" ? pose.elbowL : pose.elbowR));
};

/**
 * How the elbow, the forearm and the wrist have to turn for the pocket of the glove to look toward where the
 * ball comes from, as far as an arm goes. Work it out once, for the moment of the catch: which way
 * round is shorter can change from one picture to the next.
 */
export const openingTo = (
  pose: BodyPose,
  toward: Vec3,
  throws: "L" | "R" = "R",
  square = SQUARE,
): Opening => {
  const side: Side = throws === "R" ? "l" : "r";
  const from = normalize(toward);
  // Only the arm turns, so the trunk is the same for every way to turn it.
  const torso = solveTorso(pose, REST_SKELETON);
  const before = wristOf(pose, side, torso);
  const reachOf = (one: BodyPose): number => {
    const { wrist } = handOf(one, side);
    return length(sub(wrist, shoulderOf(torso, side, wrist)));
  };
  const longest = Math.max(ARM_LIMIT, reachOf(pose));
  const shortest = Math.min(ELBOW_ROOM, reachOf(pose));
  /** Stops counting once it is sure to be no less than `most`. */
  const costOf = (by: Opening, most = Infinity): number => {
    const turning = TURN_COSTS * (Math.abs(by.elbow) + Math.abs(by.turn) + Math.abs(by.bend));
    if (turning >= most) return turning;
    const next = opened(pose, side, by, torso);
    const off = Math.acos(clamp(dot(handOf(next, side).palm, from), -1, 1));
    const aside = Math.max(0, off - square);
    if (aside + turning >= most) return aside + turning;
    const after = wristOf(next, side, torso);
    // Past half a circle a turn looks like one the other way: go by the one that is nearer to
    // what the hand itself turned.
    const [swung, own] = [after.turn - before.turn, by.turn];
    const turned = before.turn + own + Math.atan2(Math.sin(swung - own), Math.cos(swung - own));
    const out = reachOf(next);
    const strain =
      Math.max(0, after.bend - Math.max(WRIST_BENDS, before.bend)) +
      Math.max(0, Math.abs(turned) - Math.max(FOREARM_TURNS, Math.abs(before.turn))) +
      Math.max(0, out - longest) +
      Math.max(0, shortest - out);
    const bent = !by.exact
      ? Math.max(0, after.bend - WRIST_EASY - offTheGround(handOf(next, side).wrist))
      : 0;
    return aside + turning + BEND_COSTS * bent + STRAIN_COSTS * strain;
  };
  const exact = square > 0 ? {} : { exact: true as const };
  let best: Opening = { elbow: 0, turn: 0, bend: 0, ...exact };
  let least = costOf(best);
  if (least <= 0) return best;
  const look = (step: number, [elbows, turns, bends]: readonly number[]): void => {
    const { elbow, turn, bend } = best;
    for (let e = -elbows; e <= elbows; e += 1)
      for (let i = -turns; i <= turns; i += 1)
        for (let k = -bends; k <= bends; k += 1) {
          const by = {
            elbow: elbow + e * step,
            turn: turn + i * step,
            bend: bend + k * step,
            ...exact,
          };
          const cost = costOf(by, least);
          if (cost < least - 1e-9) [best, least] = [by, cost];
        }
  };
  look(45 * DEG, [2, 4, 1]);
  for (const step of [20, 8, 3]) look(step * DEG, [1, 1, 1]);
  return best;
};

/** Turns the gloved hand by that much. The ball stays where it is in the glove. */
export const openBy = (
  pose: BodyPose,
  { elbow, turn, bend }: Opening,
  weight: number,
  throws: "L" | "R" = "R",
): BodyPose => {
  if (weight <= 0 || (!elbow && !turn && !bend)) return pose;
  const share = clamp(weight, 0, 1);
  const side: Side = throws === "R" ? "l" : "r";
  const { wrist } = handOf(pose, side);
  const torso = solveTorso(pose, REST_SKELETON);
  const out = length(sub(wrist, shoulderOf(torso, side, wrist)));
  const by = { elbow: elbow * share, turn: turn * share, bend: bend * share };
  const next = opened(pose, side, by, torso);
  return leanInto(next, side, { limit: Math.max(ARM_LIMIT, out) });
};
