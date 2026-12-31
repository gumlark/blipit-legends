import type { Vec3 } from "../field/geometry";
import { BALL_RADIUS } from "../field/geometry";
import { groundHeight } from "../field/ground";
import { surfaceAt } from "../field/playingSurface";
import { flightVelocity } from "./ballistics";
import type { BallSegment } from "./types";

/** What a hard hop on the dirt rubs into the leather, and what each metre rolled there adds. */
const HOP = 0.32;
const ROLLED = 0.1;
/** Metres a second downward that make a hop, and that make a hard one. */
const FALLS = { least: 0.5, hard: 3 };
/** Metres above the ground up to which it still touches it. */
const TOUCHES = 0.02;

/** How much of that wear a hop or a roll leaves on it when it is on the grass. */
const ON_GRASS = 0.8;

const touches = ([x, y, z]: Vec3): boolean => y - groundHeight(x, z) - BALL_RADIUS < TOUCHES;

/** What one stretch of its way adds, on the way or all at once at its end. */
const addedBy = (segment: BallSegment, next?: BallSegment): { rolls: number; hop: number } => {
  const none = { rolls: 0, hop: 0 };
  if (segment.kind === "held" || segment.kind === "dead" || !touches(segment.to)) return none;
  const { from, to, t0, t1 } = segment;
  const rolls = ROLLED * Math.hypot(to[0] - from[0], to[2] - from[2]);
  if (segment.kind === "roll") return { rolls, hop: 0 };
  const falls = -flightVelocity(segment, t1)[1];
  // A recorded arc comes in pieces, and the last but one can end just above the ground.
  const goesOnDown = next?.kind === "flight" && -flightVelocity(next, next.t0)[1] > FALLS.least;
  if (falls > FALLS.least) return { rolls: 0, hop: goesOnDown ? 0 : HOP * Math.min(1, falls / FALLS.hard) }; // prettier-ignore
  const rises = (Math.abs(segment.accel[1]) * (t1 - t0) ** 2) / 8;
  return touches(from) && rises < TOUCHES ? { rolls, hop: 0 } : none;
};

/** Dirt on it, and wear of any kind: nicks, smudges and stains. Both from 0 to 1. */
export interface BallMarks {
  soil: number;
  wear: number;
}
interface Step {
  t0: number;
  t1: number;
  from: BallMarks;
  to: BallMarks;
}
const CLEAN: BallMarks = { soil: 0, wear: 0 };
/** A ball's way is worked out once and drawn many times. */
const known = new WeakMap<readonly BallSegment[], Step[]>();

const stepsOf = (ball: readonly BallSegment[]): Step[] => {
  let steps = known.get(ball);
  if (steps) return steps;
  steps = [];
  let marks = CLEAN;
  for (const [i, segment] of ball.entries()) {
    const { t0, t1 } = segment;
    if (segment.soil !== undefined) {
      marks = { soil: segment.soil, wear: segment.wear ?? segment.soil };
      steps.push({ t0, t1: t0, from: marks, to: marks });
    }
    const { rolls, hop } = addedBy(segment, ball[i + 1]);
    if (segment.kind === "held" || segment.kind === "dead" || (!rolls && !hop)) continue;
    const onGrass = surfaceAt([segment.to[0], segment.to[2]]) === "grass";
    const added = rolls + hop;
    const to = {
      soil: Math.min(1, marks.soil + (onGrass ? 0 : added)),
      wear: Math.min(1, marks.wear + added * (onGrass ? ON_GRASS : 1)),
    };
    steps.push({ t0: hop ? t1 : t0, t1, from: marks, to });
    marks = to;
  }
  known.set(ball, steps);
  return steps;
};

/**
 * What marks the ball has. It starts as umpires hand it out, and only the ground that it has hopped
 * and rolled on by now leaves any: dirt where there is dirt, and wear on the grass too.
 */
export const marksOf = (ball: readonly BallSegment[], time: number): BallMarks => {
  const step = stepsOf(ball).findLast(({ t0 }) => t0 <= time);
  if (!step) return CLEAN;
  const { t0, t1, from, to } = step;
  if (time >= t1) return to;
  const done = (time - t0) / (t1 - t0);
  return {
    soil: from.soil + (to.soil - from.soil) * done,
    wear: from.wear + (to.wear - from.wear) * done,
  };
};
/** How dirty it is, from 0 to 1. */
export const soilOf = (ball: readonly BallSegment[], time: number): number =>
  marksOf(ball, time).soil;
