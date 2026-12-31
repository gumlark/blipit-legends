import type { BallPath, Hand } from "../contract";
import { hypot } from "../math";
import { ballAt } from "./ball";
import { gloveHandOf, pitcherBody } from "./bodies";
import type { Thing } from "./solid";

/** A ball hit straight back: what of the pitcher is in its way, and whether his glove gets there first. */
export interface OnTheMound {
  throws: Hand;
  heightCm?: number;
}

/** Seconds after contact in which he is still where his follow-through left him. */
const STAY = 0.6;
export const inTheWay = (pitcher: OnTheMound): readonly Thing[] =>
  pitcherBody(pitcher).map((part) => ({ ...part, until: STAY }));

export const isPitcher = (id: string): boolean => id.startsWith("pitcher:");

/**
 * Seconds before he moves. Measured on 84 balls hit back at softball pitchers in games: 0.202 s on
 * average, the same for amateurs and professionals (Sports Engineering, 2025).
 */
const REACTS = 0.2;
/** GUESS, m/s² that an arm gives the glove from rest: 0.36 m in the first 0.2 s. 12 to 25 is possible. */
const SPEEDS_UP = 18;
/** Metres around the middle of a glove in which it holds a ball. */
const POCKET = 0.13;
/** Metres from where the glove hangs that he gets to without a step. */
const ARM = 0.75;
/** Metres in front of the hand at which he meets the ball, ahead of his whole body. */
const IN_FRONT = 0.2;

const gloveReach = (seconds: number): number => {
  const moving = Math.max(0, seconds - REACTS);
  return POCKET + Math.min(ARM, 0.5 * SPEEDS_UP * moving * moving);
};

/**
 * The part of this tick, from 0 to 1, at which his glove meets a ball on its way past him. Null if it
 * isn't here now or he doesn't get there.
 */
export const gloveMeets = (path: BallPath, tick: number, pitcher: OnTheMound, ticks: number) => {
  const glove = gloveHandOf(pitcher);
  const front = glove.z + IN_FRONT;
  const [from, to] = [ballAt(path, tick - 1), ballAt(path, tick)];
  if (from.z <= front || to.z > front) return null;
  // Most ticks have no point of the path between them, so a straight line is exact.
  const part = (from.z - front) / (from.z - to.z);
  const at = (a: number, b: number) => a + (b - a) * part;
  const off = hypot(at(from.x, to.x) - glove.x, at(from.height, to.height) - glove.y);
  const seconds = (tick - 1 + part - path.startTick) / ticks;
  // By then he has moved, and it is a grounder like any other.
  if (seconds > STAY) return null;
  return off <= gloveReach(seconds) ? part : null;
};

/** Seconds that he needs to shake off a ball that struck him. GUESS, 0.3 to 1. */
export const SHAKEN = 0.5;

/** Did the ball strike him by then? He was over fair ground, so it is fair wherever it goes from there. */
export const struckHim = ({ strikes, startTick }: BallPath, tick: number): boolean =>
  !!strikes?.some(({ id, tick: when }) => isPitcher(id) && startTick + when <= tick);

/** Did the ball strike him in the tick that ends now? */
export const strikesHim = ({ strikes, startTick }: BallPath, tick: number): boolean =>
  !!strikes?.some(
    ({ id, tick: when }) =>
      isPitcher(id) && startTick + when > tick - 1 && startTick + when <= tick,
  );
