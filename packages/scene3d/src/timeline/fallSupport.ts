import type { Vec3 } from "../field/geometry";
import { FOREARM, UPPER_ARM } from "../motion/arms";
import { type Clothed, handPoints, type HandWear, wearOn } from "../motion/clearBody";
import { ANKLE_HEIGHT, BALL_HEIGHT, type Side, SIDES } from "../motion/skeleton";
import { jointsOf } from "../motion/solver";
import type { BodyPose } from "../motion/types";
import { mix, normalize, smooth } from "../motion/vec";
import { RADII } from "../physics/bodyFall";

/** Brace on the palm or on the closed glove. Ease off as the shoulder
 * moves out of reach so the arm never has to stretch to support the rise. */
const brace = (
  pose: BodyPose,
  side: Side,
  shoulder: Vec3,
  wear: HandWear,
  weight: number,
  settle: number,
  floor: (at: Vec3) => number,
) => {
  const glove = wear !== "bare";
  const left = side === "l";
  const wrist = left ? "handL" : "handR";
  const dir = left ? "handDirL" : "handDirR";
  const palm = left ? "palmL" : "palmR";
  const [x, , z] = pose[wrist];
  const [a, b, c] = shoulder;
  // The bare wrist sits above the palm pad. The glove lands on its rim.
  const height = (glove ? 0.168 : 0.045) + floor(pose[wrist]);
  const reach = UPPER_ARM + FOREARM;
  const k = weight * (1 - smooth((b - height - reach + 0.12) / 0.11));
  if (!k && pose[wrist][1] > 0.36) return;
  const horizontal = Math.sqrt(Math.max(0, (reach - 0.025) ** 2 - (b - height) ** 2));
  const scale = Math.min(1, horizontal / Math.max(0.001, Math.hypot(x - a, z - c)));
  const forward = normalize([x - a, 0, z - c], [0, 0, 1]);
  const pitch = glove ? 0 : -0.04;
  const down: Vec3 = [
    -forward[0] * Math.sin(pitch),
    -Math.cos(pitch),
    -forward[2] * Math.sin(pitch),
  ];
  const along: Vec3 = [
    forward[0] * Math.cos(pitch),
    -Math.sin(pitch),
    forward[2] * Math.cos(pitch),
  ];
  pose[wrist] = mix(pose[wrist], [a + (x - a) * scale, height, c + (z - c) * scale], k);
  pose[dir] = normalize(mix(pose[dir], along, k));
  pose[palm] = normalize(mix(pose[palm], down, k));
  if (!glove) pose[left ? "gripL" : "gripR"] *= 1 - k;
  const min = Math.min(...handPoints(pose, side, wear).map((p) => p[1]));
  const [wx, wy, wz] = pose[wrist];
  // An open palm rests flat. Through the turn allow for curled
  // fingertips and seams missing from the low-resolution outline.
  const seam = glove ? 0.04 : 0.032;
  const bottom = floor(pose[wrist]) - min + seam * (1 - k * k) - 0.004 * k;
  pose[wrist] = [wx, wy + Math.max(0, bottom - wy) * settle, wz];
};

/** Use the lowest solved contact through the roll and rise, leaving
 * the airborne part of a physics fall alone. */
export const supportFall = (
  pose: BodyPose,
  settle: number,
  hands: number,
  kit: Pick<Clothed, "glove" | "throws">,
  floor: (at: Vec3) => number,
): BodyPose => {
  if (!settle) return pose;
  const j = jointsOf(pose);
  let low = Math.min(
    j.pelvis[1] - RADII.pelvis,
    j.spine_03[1] - RADII.chest,
    j.head[1] - RADII.head,
  );
  for (const side of SIDES) {
    low = Math.min(
      low,
      j[`lowerarm_${side}`][1] - RADII.upperarm,
      j[`calf_${side}`][1] - floor(j[`calf_${side}`]) - RADII.thigh,
      j[`foot_${side}`][1] - floor(j[`foot_${side}`]) - ANKLE_HEIGHT,
      j[`ball_${side}`][1] - floor(j[`ball_${side}`]) - BALL_HEIGHT,
    );
  }
  const y = -low * settle;
  const shift = ([a, b, c]: Vec3): Vec3 => [a, b + y, c];
  const out = {
    ...pose,
    pelvis: shift(pose.pelvis),
    footL: shift(pose.footL),
    footR: shift(pose.footR),
    handL: shift(pose.handL),
    handR: shift(pose.handR),
  };
  for (const side of SIDES)
    brace(out, side, shift(j[`upperarm_${side}`]), wearOn(kit, side), hands, settle, floor);
  return out;
};
