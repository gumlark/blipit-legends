import type { Vec3 } from "../field/geometry";
import { FOREARM, orientHand, UPPER_ARM } from "./arms";
import { handPoints, type HandWear } from "./clearBody";
import { shoulderOf } from "./frame";
import { ballPoint, leanInto, wristOf } from "./reach";
import { GLOVE_POCKET, handPoint, REST_SKELETON, type Side } from "./skeleton";
import { solveJoint, solveTorso } from "./solver";
import type { BodyPose } from "./types";
import {
  add,
  alignFrame,
  axisAngle,
  clamp,
  cross,
  DEG,
  dot,
  length,
  lerp,
  normalize,
  perpendicular,
  reject,
  rotate,
  scale,
  sub,
} from "./vec";

/** Radians about the reach line, down the forearm and at the wrist, respectively. */
export interface DiveGrip {
  elbow: number;
  turn: number;
  flex: number;
  wear: HandWear;
}

const FORWARD: Vec3 = [1, 0, 0];
const THUMB: Vec3 = [0, 1, 0];
const OUT: Vec3 = [0, 0, 1];
const ZERO: Vec3 = [0, 0, 0];
const POLE: Vec3 = [0, -1, 0];

const hand = (pose: BodyPose, side: Side) =>
  side === "l"
    ? { wrist: pose.handL, dir: pose.handDirL, palm: pose.palmL, pole: pose.elbowL }
    : { wrist: pose.handR, dir: pose.handDirR, palm: pose.palmR, pole: pose.elbowR };

/** Carry the arm's bend plane from the original movement. Projecting the old elbow
 * on a new reach direction can flip it as the shoulder passes the glove. */
const armOf = (before: BodyPose, side: Side) => {
  const { wrist, pole, dir, palm } = hand(before, side);
  const torso = solveTorso(before, REST_SKELETON);
  const start = shoulderOf(torso, side, wrist);
  const { end, joint } = solveJoint(start, wrist, pole, UPPER_ARM, FOREARM);
  const f = normalize(sub(end, joint));
  const back = normalize(reject(sub(start, joint), f), perpendicular(f));
  const { bend, turn } = wristOf(before, side, torso);
  const k = bend < 1e-6 ? 1 : bend / Math.sin(bend);
  return {
    line: normalize(sub(handPoint(side, { wrist, dir, palm }, GLOVE_POCKET), start)),
    normal: cross(f, back),
    turn: side === "l" ? turn : -turn,
    flex: -dot(f, palm) * k,
    tilt: dot(f, cross(dir, palm)) * k,
  };
};

/** In the forearm frame. Turn the thumb first, then bend the hand and glove together. */
const gloveOf = (side: Side, arm: ReturnType<typeof armOf>, grip: DiveGrip, share: number) => {
  const turn = lerp(arm.turn, grip.turn, share);
  const flex = lerp(arm.flex, grip.flex, share);
  const tilt = arm.tilt * (1 - share);
  const flat = orientHand(side, THUMB, ZERO, FORWARD, turn / DEG, 0);
  const axis = add(scale(cross(FORWARD, flat.palm), flex), scale(flat.palm, tilt));
  const curl = axisAngle(normalize(axis), Math.hypot(flex, tilt));
  const dir = rotate(curl, FORWARD);
  const palm = rotate(curl, flat.palm);
  const pocket = handPoint(side, { wrist: [FOREARM, 0, 0], dir, palm }, GLOVE_POCKET);
  return { dir, palm, pocket };
};

/** The elbow-to-pocket vector is fixed once the wrist is set. Solve for the
 * upper arm in the elbow plane, then turn both links onto the actual ball.
 * The shoulder socket follows the wrist a little, so update it on each pass. */
const diveAt = (pose: BodyPose, before: BodyPose, throws: "L" | "R") => {
  const side = throws === "R" ? "l" : "r";
  const arm = armOf(before, side);
  const target = ballPoint(pose, "glove", throws);
  const torso = solveTorso(pose, REST_SKELETON);
  const start = shoulderOf(torso, side, hand(pose, side).wrist);
  return (grip: DiveGrip, share: number, lift = 0) => {
    const h = add(target, [0, lift, 0]);
    const { dir, palm, pocket } = gloveOf(side, arm, grip, share);
    const radius = 2 * UPPER_ARM * Math.hypot(pocket[0], pocket[1]);
    const offset = Math.atan2(pocket[1], pocket[0]);
    const squared = UPPER_ARM ** 2 + dot(pocket, pocket);
    const toWrist = sub(scale(FORWARD, FOREARM), pocket);
    let shoulder = start;
    let out = pose;
    for (let i = 0; i < 4; ++i) {
      const line = sub(h, shoulder);
      const cosine = (dot(line, line) - squared) / radius;
      const bend = clamp(Math.acos(clamp(cosine, -1, 1)) - offset, 8 * DEG, 150 * DEG);
      const upper = scale([Math.cos(bend), -Math.sin(bend), 0], UPPER_ARM);
      const to = normalize(line);
      const arc = axisAngle(
        normalize(cross(arm.line, to), perpendicular(to)),
        Math.acos(clamp(dot(arm.line, to), -1, 1)),
      );
      const normal = rotate(axisAngle(to, grip.elbow * share), rotate(arc, arm.normal));
      const rotation = alignFrame(add(upper, pocket), OUT, line, normal);
      const fingers = rotate(rotation, dir);
      const face = rotate(rotation, palm);
      const elbow = rotate(rotation, POLE);
      const wrist = add(h, rotate(rotation, toWrist));
      out =
        side === "l"
          ? { ...pose, handL: wrist, handDirL: fingers, palmL: face, elbowL: elbow }
          : { ...pose, handR: wrist, handDirR: fingers, palmR: face, elbowR: elbow };
      shoulder = shoulderOf(torso, side, wrist);
    }
    return leanInto(out, side);
  };
};

/** Choose the turn once, before playback. A diver can show the pocket
 * forehand or backhand, but cannot swap between them halfway down. */
export const planDive = (
  pose: BodyPose,
  before: BodyPose,
  toward: Vec3,
  throws: "L" | "R",
  wear: HandWear,
): DiveGrip => {
  const side = throws === "R" ? "l" : "r";
  const at = diveAt(pose, before, throws);
  const from = normalize(toward);
  let best = { elbow: 0, turn: 0, flex: 0, wear };
  let least = Infinity;
  // The elbow can circle a reach farther than the forearm can roll.
  // Keep the wrist within 55 degrees of flexion with no sideways bend at contact.
  for (let e = -120; e <= 120; e += 30)
    for (let t = -90; t <= 90; t += 30)
      for (let f = -55; f <= 55; f += 27.5) {
        const grip = { elbow: e * DEG, turn: t * DEG, flex: f * DEG, wear };
        const next = at(grip, 1);
        const { palm, wrist, pole } = hand(next, side);
        const torso = solveTorso(next, REST_SKELETON);
        const shoulder = shoulderOf(torso, side, wrist);
        const gap = length(sub(wrist, solveJoint(shoulder, wrist, pole, UPPER_ARM, FOREARM).end));
        const { bend, turn } = wristOf(next, side, torso);
        const mismatch =
          Math.abs((side === "l" ? turn : -turn) - grip.turn) +
          Math.abs(bend - Math.abs(grip.flex));
        const off = Math.acos(clamp(dot(from, palm), -1, 1));
        const effort =
          0.08 * Math.abs(grip.elbow) + 0.04 * Math.abs(grip.turn) + 0.1 * Math.abs(grip.flex);
        // Compare radians. Missing the ball by a centimetre costs about
        // 52 degrees of aim, grazing the dirt by that much costs about five.
        let cost = off + effort + mismatch + gap * 90;
        if (cost < least && wrist[1] < 0.35) {
          const bottom = wrist[1] + Math.min(...handPoints(next, side, wear).map((p) => p[1]));
          cost += Math.max(0, -bottom) * 9;
        }
        if (cost < least) {
          best = grip;
          least = cost;
        }
      }
  return best;
};

/** After possession the ground supports the leather. Lift the held ball and
 * solve for the arm again, without changing the incoming flight or catch. */
export const receiveDive = (
  pose: BodyPose,
  before: BodyPose,
  throws: "L" | "R",
  grip: DiveGrip,
  share: number,
  support: number,
): BodyPose => {
  const side = throws === "R" ? "l" : "r";
  const at = diveAt(pose, before, throws);
  let out = at(grip, share);
  let lift = 0;
  for (let i = 0; support > 0 && i < 3; i++) {
    const { wrist } = hand(out, side);
    if (wrist[1] > 0.35) break;
    const bottom = wrist[1] + Math.min(...handPoints(out, side, grip.wear).map((p) => p[1]));
    // The outline misses up to 23 mm of the closed and opening leather in
    // the saved landings. Leave room for that seam above the ground.
    const short = (0.025 - bottom + lift) * support - lift;
    if (short < 0.001) break;
    lift += short;
    out = at(grip, share, lift);
  }
  return out;
};
