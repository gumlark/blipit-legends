import type { Vec3 } from "../field/geometry";
import { FOREARM, UPPER_ARM } from "./arms";
import OUTLINE from "./bodyOutline.json";
import {
  type Build,
  found,
  isInside,
  isNear,
  placeBody,
  type Placed,
  ramp,
  type Torso,
} from "./bodyShape";
import { shoulderOf } from "./frame";
import { type GloveKind, LOOSE_GRIP, REST_HANDS, REST_SKELETON, type Side } from "./skeleton";
import { solveJoint, solveTorso } from "./solver";
import type { BodyPose, Quat } from "./types";
import {
  add,
  addScaled,
  alignFrame,
  axisAngle,
  cross,
  DEG,
  dot,
  length,
  lerp,
  mix,
  normalize,
  rotate,
  scale,
  smooth,
  sub,
} from "./vec";

const { max, min } = Math;

/**
 * Keeps hands, gloves and forearms out of their owner's body. Movements are made for one slim
 * figure, while players come in many builds and wear loose clothes: the same hand position that
 * hangs beside a slim hip is inside a bigger one. The outline is measured on the player models
 * (`bodyOutline.integration.test.ts`), so it is known here without loading them.
 */
export type HandWear = "bare" | "glove" | "mitt" | "first";
export interface Clothed {
  build: Build;
  glove: "none" | GloveKind;
  throws: "L" | "R";
}
export const wearOn = (
  { glove, throws }: Pick<Clothed, "glove" | "throws">,
  side: Side,
): HandWear =>
  glove === "none" || (side === "l") !== (throws === "R")
    ? "bare"
    : glove === "field"
      ? "glove"
      : glove;

/** Where along a forearm to look, from the elbow, and how thick the arm is there. */
const FOREARM_AT = [
  [0.08, 0.055],
  [0.25, 0.06],
  [0.5, 0.05],
  [0.75, 0.037],
  [1, 0.03],
] as const;
/** A hand may press this far into cloth and flesh, metres. */
const PRESS = 0.006;
/** Fingers bend at three joints and the outline only at one, so they are kept a little farther off. */
const FINGER_MARGIN = 0.004;
/** How much lower an elbow points, as a share of how far its hand was lifted. */
const ELBOW_STAYS = 1;
const ROUNDS = 8;
/** Farther than this no arm is moved, metres: past that a movement needs its own correction. */
const MOST = 0.35;

const FINGERS = sub(REST_SKELETON.bones.fingers_l.position, REST_SKELETON.bones.hand_l.position);
const CURL_AXIS = normalize(cross(REST_HANDS.l.direction, REST_HANDS.l.palm));

/**
 * How far around the knuckles fingertips are, for the fingers `packages/scene3d/scripts/characters/grip.py`
 * makes: seen from there, hanging loose and in a fist.
 */
const [LOOSE_CURL, FIST_CURL] = [54 * DEG, 125 * DEG];
const curlOf = (grip: number): number =>
  grip < LOOSE_GRIP
    ? (max(0, grip) / LOOSE_GRIP) * LOOSE_CURL
    : lerp(LOOSE_CURL, FIST_CURL, (min(1, grip) - LOOSE_GRIP) / (1 - LOOSE_GRIP));

/** Points on the outside of a hand or glove from its wrist, turned as the hand is. */
export const handPoints = (pose: BodyPose, side: Side, wear: HandWear): Vec3[] => {
  const left = side === "l";
  const { direction, palm } = REST_HANDS[side];
  const turn = alignFrame(
    direction,
    palm,
    left ? pose.handDirL : pose.handDirR,
    left ? pose.palmL : pose.palmR,
  );
  const curl = axisAngle(CURL_AXIS, curlOf(left ? pose.gripL : pose.gripR));
  const { solid, fingers } = OUTLINE.hands[wear];
  // The fingers come last: `freeArm` counts on it.
  const all = [
    ...(solid as unknown as Vec3[]),
    ...(fingers as unknown as Vec3[]).map((p) => add(FINGERS, rotate(curl, sub(p, FINGERS)))),
  ];
  return all.map(([x, y, z]) => rotate(turn, [left ? x : -x, y, z]));
};

/** A hand's own ball: its middle, out from the wrist, and its reach however the fingers curl. */
const HAND_MIDDLE = 0.09;
const HAND_RADIUS = Object.fromEntries(
  Object.entries(OUTLINE.hands).map(([wear, { solid, fingers }]) => {
    const middle = scale(REST_HANDS.l.direction, HAND_MIDDLE);
    const far = (points: number[][], from: Vec3) =>
      max(0, ...points.map((p) => length(sub(p as unknown as Vec3, from))));
    const curled = length(sub(FINGERS, middle)) + far(fingers, FINGERS);
    return [wear, max(far(solid, middle), curled)];
  }),
) as Record<HandWear, number>;
const HAND_MARGIN = 0.012;
const THICKEST = max(...FOREARM_AT.map(([, thick]) => thick));

const ORIGIN: Vec3 = [0, 0, 0];
interface Arm {
  wrist: Vec3;
  pole: Vec3;
}

interface Geometry {
  torso: Torso;
  body: readonly Placed[];
  hands: Partial<Record<Side, Vec3[]>>;
}

/** The nearest place for one arm where neither forearm nor hand is inside; null if it is fine. */
const freeArm = (
  pose: BodyPose,
  side: Side,
  wear: HandWear,
  { torso, body, hands }: Geometry,
): Arm | null => {
  const left = side === "l";
  const handDirection = normalize(left ? pose.handDirL : pose.handDirR);
  let wrist = left ? pose.handL : pose.handR;
  let pole = left ? pose.elbowL : pose.elbowR;
  for (let round = 0; round < ROUNDS; round++) {
    const shoulder = shoulderOf(torso, side, wrist);
    const { joint, end } = solveJoint(shoulder, wrist, pole, UPPER_ARM, FOREARM);
    // Ways out times depth cubed, over depths squared: a smooth maximum.
    const hand = [0, 0, 0];
    const elbow = [0, 0, 0];
    let [total, onArms] = [0, 0];
    const look = (point: Vec3, thick: number, share: number, near: Placed[], onArm = false) => {
      for (const placed of near) {
        if (!isInside(placed, point, thick, onArm ? joint : end)) continue;
        const weight = found.depth ** 2;
        const push = found.depth * weight;
        hand[0] += found.x * push * share;
        hand[1] += found.y * push * share;
        hand[2] += found.z * push * share;
        total += weight;
        if (!onArm) continue;
        elbow[0] += found.x * push;
        elbow[1] += found.y * push;
        elbow[2] += found.z * push;
        onArms += weight;
      }
    };
    // An elbow swings out on its own while the arm is bent; a straight arm has to go as a whole.
    const straight = ramp(length(sub(end, shoulder)) / (UPPER_ARM + FOREARM), 0.7, 0.95);
    const middleOfArm = addScaled(end, sub(joint, end), 0.5);
    const besideArm = body.filter((part) => isNear(part, middleOfArm, FOREARM / 2 + THICKEST));
    for (const [k, thick] of FOREARM_AT)
      look(
        addScaled(joint, sub(end, joint), k),
        thick - PRESS,
        lerp(min(1, 0.4 + k), 1.4 - 0.4 * k, straight),
        besideArm,
        true,
      );
    const middleOfHand = addScaled(end, handDirection, HAND_MIDDLE);
    const near = body.filter((part) => isNear(part, middleOfHand, HAND_RADIUS[wear] + HAND_MARGIN));
    if (near.length) {
      const points = (hands[side] ??= handPoints(pose, side, wear));
      const palm = OUTLINE.hands[wear].solid.length;
      points.forEach((point, i) => {
        const finger = i >= palm;
        const thick = wear !== "bare" ? HAND_MARGIN : finger ? FINGER_MARGIN : -PRESS;
        look(add(end, point), thick, 1, near);
      });
    }
    if (total < 1e-5) {
      if (!round) return null;
      break;
    }
    wrist = addScaled(wrist, hand as unknown as Vec3, 1 / total);
    // The elbow swings out about the line from shoulder to wrist.
    const middle = scale(add(shoulder, end), 0.5);
    pole = sub(addScaled(joint, elbow as unknown as Vec3, 1 / max(onArms, 1e-9)), middle);
    // A thigh that comes up lifts the glove, and the elbow stays down.
    const lifted = max(0, hand[1] / total);
    pole = sub(pole, [0, ELBOW_STAYS * lifted, 0]);
  }
  return { wrist, pole };
};

/** Wrists nearer than this belong together, on a bat or around a ball; from `APART` on, not. */
const [TOGETHER, APART] = [0.2, 0.32];

/**
 * How far a pose's arms have to go to be out of the body: twelve numbers, for the left and right
 * wrist and then the direction of the left and right elbow. They are seen from the hips, so that
 * they stay the same when one movement hands over to the next and the body's own frame turns.
 */
export type ArmShift = Float64Array;
export const UNMOVED: ArmShift = new Float64Array(12);

const aboutUp = (yaw: number): Quat => axisAngle([0, 1, 0], yaw);

/** Metres two joined hands may go beyond the middle of where each has to go. */
const BEYOND = 0.05;
/** Goes on from `way` until it is as far as each arm has to go, in that arm's direction. */
const farEnough = (way: Vec3, arms: readonly Vec3[]): Vec3 => {
  let out = way;
  for (let round = 0; round < 4; round += 1)
    for (const go of arms) {
      const far = length(go);
      if (far > 1e-9) out = addScaled(out, go, max(0, far - dot(out, go) / far) / far);
    }
  const more = sub(out, way);
  const far = length(more);
  return far > BEYOND ? addScaled(way, more, BEYOND / far) : out;
};

const shiftOnce = (pose: BodyPose, wearer: Clothed, geometry: Geometry): ArmShift => {
  const left = freeArm(pose, "l", wearOn(wearer, "l"), geometry);
  const right = freeArm(pose, "r", wearOn(wearer, "r"), geometry);
  if (!left && !right) return UNMOVED;
  const goL = left ? sub(left.wrist, pose.handL) : ORIGIN;
  const goR = right ? sub(right.wrist, pose.handR) : ORIGIN;
  const [farL, farR] = [length(goL), length(goR)];
  const inGlove = pose.inGlove ?? 0;
  // A hand in the glove stays where it is in there, however far the wrists are from each other.
  const pair = max(inGlove, 1 - smooth(ramp(length(sub(pose.handL, pose.handR)), TOGETHER, APART)));
  const middle =
    farL + farR > 1e-9 ? scale(add(scale(goL, farL), scale(goR, farR)), 1 / (farL + farR)) : ORIGIN;
  const both = inGlove > 0 ? mix(middle, farEnough(middle, [goL, goR]), inGlove) : middle;
  const hand = (go: Vec3): Vec3 => {
    const own = addScaled(scale(go, 1 - pair), both, pair);
    const far = length(own);
    return far > MOST ? scale(own, MOST / far) : own;
  };
  const elbow = (arm: Arm | null, pole: Vec3): Vec3 => {
    const was = normalize(pole);
    return arm ? sub(normalize(arm.pole, was), was) : ORIGIN;
  };
  const shift = new Float64Array(12);
  const toHips = aboutUp(-pose.pelvisRot[0]);
  const ways = [hand(goL), hand(goR), elbow(left, pose.elbowL), elbow(right, pose.elbowR)];
  ways.forEach((way, i) => shift.set(rotate(toHips, way), 3 * i));
  return shift;
};

const shiftBetween = (from: BodyPose, to: BodyPose): ArmShift => {
  const toHips = aboutUp(-from.pelvisRot[0]);
  const shift = new Float64Array(12);
  [
    sub(to.handL, from.handL),
    sub(to.handR, from.handR),
    sub(to.elbowL, normalize(from.elbowL)),
    sub(to.elbowR, normalize(from.elbowR)),
  ].forEach((way, i) => shift.set(rotate(toHips, way), 3 * i));
  return shift;
};

export const shiftArms = (pose: BodyPose, by: ArmShift): BodyPose => {
  if (by === UNMOVED) return pose;
  const fromHips = aboutUp(pose.pelvisRot[0]);
  const at = (i: number): Vec3 => rotate(fromHips, [by[i], by[i + 1], by[i + 2]]);
  return {
    ...pose,
    handL: add(pose.handL, at(0)),
    handR: add(pose.handR, at(3)),
    elbowL: add(normalize(pose.elbowL), at(6)),
    elbowR: add(normalize(pose.elbowR), at(9)),
  };
};

/** Times that arms which move as a pair are looked at again. */
const AGAIN = 3;
/**
 * The way out of the body for both arms. One arm that takes the other along, because its hand is in
 * the glove, may take it into the body: so where they got to is looked at again.
 */
export const armShift = (pose: BodyPose, wearer: Clothed): ArmShift => {
  // Only wrists and elbows change between passes. The torso and legs stay put.
  const torso = solveTorso(pose, REST_SKELETON);
  const body = placeBody(pose, torso, wearer.build, wearer.glove === "mitt");
  // Grip and orientation stay fixed too. Hand points are relative to the moving wrist.
  const geometry: Geometry = { torso, body, hands: {} };
  const first = shiftOnce(pose, wearer, geometry);
  if (first === UNMOVED || !pose.inGlove) return first;
  let moved = shiftArms(pose, first);
  for (let round = 0; round < AGAIN; round++) {
    const more = shiftOnce(moved, wearer, geometry);
    if (more === UNMOVED) break;
    moved = shiftArms(moved, more);
  }
  return shiftBetween(pose, moved);
};
