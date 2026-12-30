import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { RUBBER } from "@blipit/scene3d/field/geometry";
import type { Lean } from "@blipit/scene3d/motion";
import type { Quat } from "@blipit/scene3d/motion/types";
import {
  axisAngle,
  clamp,
  conjugate,
  cross,
  dot,
  normalize,
  perpendicular,
  rotate,
} from "@blipit/scene3d/motion/vec";
import { armKey, handTurn, leanToThrow } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, PitchGrip, ReachConstraint } from "@blipit/scene3d/timeline/types";

/**
 * How far in front of the rubber, metres of the reference athlete, a ball is let go without a longer
 * stride: the hand is some 35 centimetres ahead of a shoulder that goes that far by itself.
 */
const LETS_GO = 1.5;

/** Metres farther than usual that he has to go for a ball that leaves the hand at `z`. */
export const stridesFor = (z: number, height: number): number =>
  Math.max(0, (z - RUBBER[1]) / height - LETS_GO);

const DEG = Math.PI / 180;

/**
 * Which way the ball rolls off the fingers of a right hand: degrees from straight over the
 * fingertips, the way a fastball goes, toward off the side of the first finger, as a football is
 * thrown. Wrists of real pitchers go 20 to 25 degrees farther round for a curveball than for a
 * fastball, and the fingers do the rest.
 */
const ROLLS_OVER: Record<PitchGrip, number> = {
  fastball: 10,
  sinker: 30,
  cutter: 25,
  splitter: 25,
  changeup: 35,
  slider: 50,
  curveball: 75,
};
/** How much of the spin goes round the fingers themselves, as a gyroball's or a bullet's does. */
const ROUND_FINGERS = 0.3;
/** Farther than this no wrist and forearm turn from the way that they throw a fastball. */
const MOST_TURNED = 50 * DEG;

/** Seconds that a hand takes to get up to speed with the ball, and to get back to its own way. */
const RUN_UP = 0.12;
const RUN_OUT = 0.14;
/** Radians an arm swings on at most until then: farther round, there would be two ways to go. */
const SWINGS_ON = 2.3;

type Leaning = ReachConstraint & { leans: Lean };

/** The spin that a hand gives a ball with this grip, in the hand's own frame. */
const spinInHand = (grip: PitchGrip, throws: "L" | "R"): Vec3 => {
  const over = ROLLS_OVER[grip] * DEG;
  const [x, y, z] = normalize([Math.cos(over), Math.sin(over), ROUND_FINGERS]);
  // A left hand is a right one in a mirror, where things turn the other way.
  return throws === "R" ? [x, y, z] : [x, -y, -z];
};

const angleBetween = (a: Vec3, b: Vec3): number =>
  Math.acos(clamp(dot(normalize(a), normalize(b)), -1, 1));

const turnBetween = (from: Vec3, to: Vec3): Quat =>
  axisAngle(
    normalize(cross(from, to), perpendicular(from)),
    Math.min(MOST_TURNED, angleBetween(from, to)),
  );

export interface Release {
  t: number;
  at: Vec3;
  velocity: Vec3;
  /** Radians a second round each axis. */
  spin?: Vec3;
  grip: PitchGrip;
}

/**
 * How a pitcher lets go: the hand gets up to the speed of the ball, is exactly as fast as the ball
 * where the two part, and is turned so that the ball rolls off the fingers the way it spins.
 */
export const releaseOf = (
  track: ActorTrack,
  { t, at, velocity, spin, grip }: Release,
): ReachConstraint => {
  const swings = (leans: Lean): Leaning => {
    const reach: Leaning = { t, hand: "throwing", target: at, ease: 0.18, leans };
    const letGo = armKey(track, reach, 0, { at, velocity });
    let after = armKey(track, reach, RUN_OUT);
    while (after.after > 0.05 && angleBetween(letGo.arm, after.arm) > SWINGS_ON)
      after = armKey(track, reach, after.after - 0.02);
    return { ...reach, carries: [armKey(track, reach, -RUN_UP), letGo, after] };
  };
  const straight = swings(leanToThrow(track, t, { at, velocity }));
  if (!spin) return straight;
  const held = handTurn({ ...track, reaches: [...track.reaches, straight] }, t, "throwing");
  const wanted = normalize(rotate(conjugate(held), spin));
  const turned = turnBetween(spinInHand(grip, track.throws), wanted);
  return { ...swings(leanToThrow(track, t, { at, velocity }, turned)), turned };
};
