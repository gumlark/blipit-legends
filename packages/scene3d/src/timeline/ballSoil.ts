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

const touches = ([x, y, z]: Vec3): boolean =>
  y - groundHeight(x, z) - BALL_RADIUS < TOUCHES && surfaceAt([x, z]) !== "grass";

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

interface Step {
  t0: number;
  t1: number;
  from: number;
  to: number;
}
/** A ball's way is worked out once and drawn many times. */
const known = new WeakMap<readonly BallSegment[], Step[]>();

const stepsOf = (ball: readonly BallSegment[]): Step[] => {
  let steps = known.get(ball);
  if (steps) return steps;
  steps = [];
  let soil = 0;
  for (const [i, segment] of ball.entries()) {
    const { t0, t1 } = segment;
    if (segment.soil !== undefined) {
      soil = segment.soil;
      steps.push({ t0, t1: t0, from: soil, to: soil });
    }
    const { rolls, hop } = addedBy(segment, ball[i + 1]);
    if (!rolls && !hop) continue;
    const to = Math.min(1, soil + rolls + hop);
    steps.push({ t0: hop ? t1 : t0, t1, from: soil, to });
    soil = to;
  }
  known.set(ball, steps);
  return steps;
};

/**
 * How dirty the ball is, from 0 to 1. It starts clean, and only the dirt that it has hopped and
 * rolled on by now leaves marks on it.
 */
export const soilOf = (ball: readonly BallSegment[], time: number): number => {
  const step = stepsOf(ball).findLast(({ t0 }) => t0 <= time);
  if (!step) return 0;
  const { t0, t1, from, to } = step;
  return time >= t1 ? to : from + ((to - from) * (time - t0)) / (t1 - t0);
};
