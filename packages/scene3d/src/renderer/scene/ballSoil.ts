import type { Vec3 } from "../../field/geometry";
import { BALL_RADIUS } from "../../field/geometry";
import { groundHeight } from "../../field/ground";
import type { BallSegment } from "../../timeline/types";
import { surfaceAt } from "../ballpark/surface";

/** What a hop on the dirt rubs into the leather, and what each metre rolled there adds. */
const HOP = 0.4;
const ROLLED = 0.12;
/** Metres above the ground up to which it still touches it. */
const TOUCHES = 0.02;

const isDown = ([x, y, z]: Vec3): boolean => y - groundHeight(x, z) - BALL_RADIUS < TOUCHES;
const onDirt = ([x, , z]: Vec3): boolean => surfaceAt([x, z]) !== "grass";

type Known = { length: number; steps: { t0: number; t1: number; from: number; to: number }[] };
/** A ball's way is worked out once and drawn many times. In practice it grows while it is shown. */
const known = new WeakMap<readonly BallSegment[], Known>();

const stepsOf = (ball: readonly BallSegment[]): Known["steps"] => {
  const before = known.get(ball);
  if (before?.length === ball.length) return before.steps;
  const steps: Known["steps"] = [];
  let soil = 0;
  for (const segment of ball) {
    if (segment.kind === "held" || segment.kind === "dead" || soil >= 1) continue;
    const { from, to, t0, t1 } = segment;
    if (!isDown(to) || !onDirt(to)) continue;
    const rolls = isDown(from);
    const more = rolls ? ROLLED * Math.hypot(to[0] - from[0], to[2] - from[2]) : HOP;
    const next = Math.min(1, soil + more);
    steps.push({ t0: rolls ? t0 : t1, t1, from: soil, to: next });
    soil = next;
  }
  known.set(ball, { length: ball.length, steps });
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
