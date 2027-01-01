import type { Vec3 } from "../field/geometry";
import type { BodyPose, Fingers, PitchingForm, Quat } from "./types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  conjugate,
  fromYawPitchRoll,
  mix,
  multiply,
  normalize,
  rotate,
  slerp,
  smooth,
  sub,
  toYawPitchRoll,
} from "./vec";

/**
 * A throw that came out of forces: muscles turned the joints of a body with weight, and only push and
 * friction of the fingers moved the ball. Worked out offline, see `throws/README.md`.
 *
 * Everything is a right-hander's, in the actor's own frame for the reference athlete, like a pose.
 */
export interface ForcedThrow {
  /** The pitcher's own movement before and after, which the forces were aimed along. */
  motion: { name: "pitch_stretch" | "pitch_windup"; style: number; form: PitchingForm };
  /** Seconds from letting go to the first moment, and between moments. */
  from: number;
  every: number;
  /** One row per moment, see `ROW`. */
  rows: readonly (readonly number[])[];
  /** Where the ball is let go, metres of the reference athlete, and how fast it leaves, m/s and rad/s. */
  release: { at: Vec3; velocity: Vec3; spin: Vec3 };
}

/** Where each part starts in a row of numbers. */
const ROW = { pelvis: 0, hips: 3, chest: 7, wrist: 11, hand: 14, elbow: 18, straight: 21, ball: 23, turn: 26 }; // prettier-ignore

/** What a throw has the body do at one moment. */
export interface ForcedMoment {
  pelvis: Vec3;
  hips: Quat;
  /** Turn of the chest in the actor's frame, not on the hips. */
  chest: Quat;
  wrist: Vec3;
  /** x across the hand, y out of the palm, z toward the fingertips. */
  hand: Quat;
  /** The way the elbow points. */
  elbow: Vec3;
  /** How far first and middle finger have straightened from the grip, 0 to 1. */
  straight: readonly [index: number, middle: number];
  ball: Vec3;
  turn: Quat;
}

const vec = (row: readonly number[], at: number): Vec3 => [row[at], row[at + 1], row[at + 2]];
const quat = (row: readonly number[], at: number): Quat => [
  row[at],
  row[at + 1],
  row[at + 2],
  row[at + 3],
];

/** Between four moments in a row, without a corner at any of them. */
const through = (rows: readonly Vec3[], k: number): Vec3 => {
  const [a, b, c, d] = rows;
  return [0, 1, 2].map((n) => {
    const [into, out] = [(c[n] - a[n]) / 2, (d[n] - b[n]) / 2];
    const [k2, k3] = [k * k, k * k * k];
    return (
      b[n] * (2 * k3 - 3 * k2 + 1) +
      into * (k3 - 2 * k2 + k) +
      c[n] * (3 * k2 - 2 * k3) +
      out * (k3 - k2)
    );
  }) as unknown as Vec3;
};

const lastOf = ({ from, every, rows }: ForcedThrow): number => from + every * (rows.length - 1);

/** The throw `after` seconds from letting go; before its first moment and past its last, those. */
export const forcedMoment = (thrown: ForcedThrow, after: number): ForcedMoment => {
  const { from, every, rows } = thrown;
  const at = clamp((after - from) / every, 0, rows.length - 1 - 1e-6);
  const i = Math.floor(at);
  const k = at - i;
  const near = [i - 1, i, i + 1, i + 2].map((n) => rows[clamp(n, 0, rows.length - 1)]);
  const place = (part: number): Vec3 =>
    through(
      near.map((row) => vec(row, part)),
      k,
    );
  const turned = (part: number): Quat => slerp(quat(near[1], part), quat(near[2], part), k);
  const straight = (n: number): number =>
    near[1][ROW.straight + n] * (1 - k) + near[2][ROW.straight + n] * k;
  return {
    pelvis: place(ROW.pelvis),
    hips: turned(ROW.hips),
    chest: turned(ROW.chest),
    wrist: place(ROW.wrist),
    hand: turned(ROW.hand),
    elbow: normalize(place(ROW.elbow)),
    straight: [straight(0), straight(1)],
    ball: place(ROW.ball),
    turn: turned(ROW.turn),
  };
};

const flipped = ([x, y, z]: Vec3): Vec3 => [-x, y, z];
const flippedTurn = ([x, y, z, w]: Quat): Quat => [x, -y, -z, w];

/** Metres of the reference athlete from the rubber to his front foot, as in the engine. */
const FRONT_FOOT = 1.4;

/** The same throw by somebody bent `bow` radians farther over his front foot, to throw lower. */
export const bowedMoment = (moment: ForcedMoment, bow: number): ForcedMoment => {
  if (bow === 0) return moment;
  const over = axisAngle([1, 0, 0], bow);
  const foot: Vec3 = [0, 0, FRONT_FOOT];
  const place = (at: Vec3): Vec3 => add(foot, rotate(over, sub(at, foot)));
  return {
    ...moment,
    pelvis: place(moment.pelvis),
    hips: multiply(over, moment.hips),
    chest: multiply(over, moment.chest),
    wrist: place(moment.wrist),
    hand: multiply(over, moment.hand),
    elbow: rotate(over, moment.elbow),
    ball: place(moment.ball),
    turn: multiply(over, moment.turn),
  };
};

/** The same throw by a left-hander: everything in a mirror. */
export const mirroredMoment = (moment: ForcedMoment): ForcedMoment => ({
  ...moment,
  pelvis: flipped(moment.pelvis),
  hips: flippedTurn(moment.hips),
  chest: flippedTurn(moment.chest),
  wrist: flipped(moment.wrist),
  hand: flippedTurn(moment.hand),
  elbow: flipped(moment.elbow),
  ball: flipped(moment.ball),
  turn: flippedTurn(moment.turn),
});

/** Seconds in which the windup passes into the throw, and in which the throw passes into the finish. */
const JOINS = 0.12;
const LEAVES = 0.13;

/** How much of the body is the throw's `after` seconds from letting go, 0 to 1. */
export const forcedShare = (thrown: ForcedThrow, after: number): number =>
  Math.min(
    smooth(clamp((after - thrown.from) / JOINS, 0, 1)),
    smooth(clamp((lastOf(thrown) - after) / LEAVES, 0, 1)),
  );

/** The fingers that let the ball go straighten as it rolls off them. */
const straighter = (
  own: Fingers,
  [index, middle]: ForcedMoment["straight"],
  w: number,
): Fingers => [own[0] + (index - own[0]) * w, own[1] + (middle - own[1]) * w, own[2], own[3]];

const LOOSE: Fingers = [0, 0, 0, 0];
/** Metres from the hips to the middle of the chest, which the arms turn round with it. */
const CHEST_UP = 0.4;

/** How much of the way his eyes were level a pitcher keeps while the throw leans his trunk, 0 to 1. */
const EYES_LEVEL = 0.5;

/** A pose with `share` of the throw's body: the other arm goes along with the chest, the head halfway. */
export const throwByForce = (
  pose: BodyPose,
  moment: ForcedMoment,
  { share, throws }: { share: number; throws: "L" | "R" },
): BodyPose => {
  if (share <= 0) return pose;
  const hips = fromYawPitchRoll(pose.pelvisRot);
  const chest = multiply(hips, fromYawPitchRoll(pose.chestRot));
  const newHips = slerp(hips, moment.hips, share);
  const newChest = slerp(chest, moment.chest, share);
  const pelvis = mix(pose.pelvis, moment.pelvis, share);
  const by = multiply(newChest, conjugate(chest));
  // Both arms hang on the chest: they go where it takes them, and the throwing one on to the throw's.
  const middle = (at: Vec3, turn: Quat) => add(at, rotate(turn, [0, CHEST_UP, 0]));
  const [was, now] = [middle(pose.pelvis, chest), middle(pelvis, newChest)];
  const along = (p: Vec3): Vec3 => add(now, rotate(by, sub(p, was)));
  const right = throws === "R";
  const [hand, dir, palm, elbow] = right
    ? (["handR", "handDirR", "palmR", "elbowR"] as const)
    : (["handL", "handDirL", "palmL", "elbowL"] as const);
  const [other, otherDir, otherPalm, otherElbow] = right
    ? (["handL", "handDirL", "palmL", "elbowL"] as const)
    : (["handR", "handDirR", "palmR", "elbowR"] as const);
  const way = (from: Vec3, to: Vec3): Vec3 => normalize(addScaled(from, sub(to, from), share), to);
  const head = fromYawPitchRoll(pose.headRot);
  const newHead = slerp(multiply(newChest, head), multiply(chest, head), EYES_LEVEL);
  const own = pose.fingers ?? [LOOSE, LOOSE];
  const fingers = straighter(own[right ? 1 : 0], moment.straight, share);
  return {
    ...pose,
    pelvis,
    pelvisRot: toYawPitchRoll(newHips),
    chestRot: toYawPitchRoll(multiply(conjugate(newHips), newChest)),
    headRot: toYawPitchRoll(multiply(conjugate(newChest), newHead)),
    [other]: along(pose[other]),
    [otherDir]: rotate(by, pose[otherDir]),
    [otherPalm]: rotate(by, pose[otherPalm]),
    [otherElbow]: rotate(by, pose[otherElbow]),
    [hand]: mix(along(pose[hand]), moment.wrist, share),
    [dir]: way(rotate(by, pose[dir]), rotate(moment.hand, [0, 0, 1])),
    [palm]: way(rotate(by, pose[palm]), rotate(moment.hand, [0, 1, 0])),
    [elbow]: way(rotate(by, pose[elbow]), moment.elbow),
    fingers: right ? [own[0], fingers] : [fingers, own[1]],
  } as BodyPose;
};
