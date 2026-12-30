import type { Vec3 } from "../field/geometry";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  cross,
  dot,
  length,
  normalize,
  perpendicular,
  rotate,
  scale,
  sub,
} from "./vec";

/** Where a held ball is, seen from the shoulder, and how fast it goes from there. */
export interface CarryKey {
  /** Seconds after the ball is let go. */
  after: number;
  /** Metres of the reference athlete, in the actor's own frame. */
  arm: Vec3;
  velocity: Vec3;
}

/** The same as a turn from the way the arm points at the release, and how far out the ball is. */
interface Turned {
  after: number;
  /** Round which axis, and by how many radians. */
  turn: Vec3;
  turning: Vec3;
  out: number;
  going: number;
}

/** Nearer to the shoulder than this no elbow folds. */
const FOLDED = 0.24;
/** Seconds over which a turn is watched to tell how fast it is. */
const MOMENT = 1e-5;

const turnTo = (from: Vec3, to: Vec3): Vec3 =>
  scale(
    normalize(cross(from, to), perpendicular(from)),
    Math.acos(clamp(dot(from, normalize(to)), -1, 1)),
  );

const turnedFrom = (way: Vec3, { after, arm, velocity }: CarryKey): Turned => {
  const turn = turnTo(way, arm);
  const next = turnTo(way, addScaled(arm, velocity, MOMENT));
  return {
    after,
    turn,
    turning: scale(sub(next, turn), 1 / MOMENT),
    out: length(arm),
    going: dot(normalize(arm), velocity),
  };
};

/** Through both ends at their speeds, without a jolt between them. */
const through = (
  [from, to]: readonly [Vec3, Vec3],
  [fast, faster]: readonly [Vec3, Vec3],
  { k, seconds }: { k: number; seconds: number },
): Vec3 => {
  const [k2, k3] = [k * k, k * k * k];
  return add(
    addScaled(scale(from, 2 * k3 - 3 * k2 + 1), fast, (k3 - 2 * k2 + k) * seconds),
    addScaled(scale(to, 3 * k2 - 2 * k3), faster, (k3 - k2) * seconds),
  );
};

/**
 * Where the arm holds the ball, seen from the shoulder, or null before the hand gets up to speed and
 * once it is back on its own way. The arm swings round the shoulder and never cuts across it.
 */
export const carriedArm = (keys: readonly CarryKey[], after: number): Vec3 | null => {
  const next = keys.findIndex((key) => key.after > after);
  if (next <= 0) return null;
  const stretch = [keys[next - 1], keys[next]];
  // Turned from the end nearer to the release, whose speed has to be exact.
  const [first, second] = stretch.map((key) => Math.abs(key.after));
  const way = normalize(stretch[first < second ? 0 : 1].arm);
  const [a, b] = stretch.map((key) => turnedFrom(way, key));
  const seconds = b.after - a.after;
  const at = { k: (after - a.after) / seconds, seconds };
  const turn = through([a.turn, b.turn], [a.turning, b.turning], at);
  const [out] = through([[a.out, 0, 0], [b.out, 0, 0]], [[a.going, 0, 0], [b.going, 0, 0]], at); // prettier-ignore
  const angle = length(turn);
  const pointed = angle < 1e-9 ? way : rotate(axisAngle(scale(turn, 1 / angle), angle), way);
  return scale(pointed, Math.max(FOLDED, out));
};
