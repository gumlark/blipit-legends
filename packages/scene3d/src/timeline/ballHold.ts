import type { Vec3 } from "../field/geometry";
import { addScaled, normalize, rotate, smooth } from "../motion/vec";
import { type HandKind, handTurn, sampleActor } from "./sampling";
import type { BallSegment, PlayScript } from "./types";

/** What is round a ball that somebody holds, as far as the light can tell. */
export interface BallHold {
  hand: HandKind;
  /** From the middle of the ball to where the light comes in. */
  opens: Vec3;
  /** 0 with the hand open, 1 with it shut round the ball. */
  shut: number;
  /** From 0 to 1 while it settles in. */
  share: number;
}

/** The grip at which a glove lies open, and at which it has shut round a ball. */
const GRIP = { open: 0.3, shut: 1 };
/** Seconds in which it goes dark round a ball that lands there. */
const SETTLES = 0.05;

/** How the ball is held at a moment, or null while it is on its own. */
export const sampleBallHold = (
  { actors }: Pick<PlayScript, "actors">,
  ball: readonly BallSegment[],
  t: number,
): BallHold | null => {
  const now = Math.max(
    0,
    ball.findLastIndex(({ t0 }) => t0 <= t),
  );
  const segment = ball[now];
  if (segment?.kind !== "held") return null;
  const { by, hand, t0 } = segment;
  const holder = actors.find(({ role }) => role === by);
  if (!holder) return null;
  const { pose } = sampleActor(holder, t);
  const left = (hand === "glove") === (holder.throws === "R");
  const grip = left ? pose.gripL : pose.gripR;
  const shut = Math.min(1, Math.max(0, (grip - GRIP.open) / (GRIP.shut - GRIP.open)));
  const turn = handTurn(holder, t, hand);
  // Out of the palm and past the fingertips, never past the heel. The more so the more it is shut.
  const opens = normalize(
    addScaled(rotate(turn, [0, 1, 0]), rotate(turn, [0, 0, 1]), 0.55 + 0.6 * shut),
  );
  const share = now === 0 ? 1 : smooth(Math.min(1, Math.max(0, (t - t0) / SETTLES)));
  return { hand, opens, shut, share };
};
