import type { Vec3 } from "../field/geometry";
import { lerp, mix, normalize, rotate, smooth } from "../motion/vec";
import { type ActorFrame, HAND_CHANGE, type HandKind, sampleActor, turnOfHand } from "./sampling";
import type { BallSegment, PlayScript } from "./types";

/** What is round a ball that somebody holds, as far as the light can tell. */
export interface BallHold {
  /** 1 in a glove, 0 in a bare hand, and between them while it goes from one to the other. */
  gloved: number;
  /** From the middle of the ball to where the light comes in. */
  opens: Vec3;
  /** 0 with the hand open, 1 with it shut round the ball. */
  shut: number;
  /** From 0 to 1 while it settles in, and back while it leaves. */
  share: number;
}

/** The grip at which a glove lies open, and at which it has shut round a ball. */
const GRIP = { open: 0.3, shut: 1 };
/** Seconds in which it goes dark round a ball that lands there, and light on one that leaves. */
const SETTLES = 0.05;

const inHand = (frame: ActorFrame, throws: "L" | "R", hand: HandKind): Omit<BallHold, "share"> => {
  const left = (hand === "glove") === (throws === "R");
  const grip = left ? frame.pose.gripL : frame.pose.gripR;
  const shut = Math.min(1, Math.max(0, (grip - GRIP.open) / (GRIP.shut - GRIP.open)));
  // Out of the palm. A hand is open past the fingertips, and a glove that shuts comes down over them
  // until the light is left only near the heel. Measured on the leather in glove.test.ts.
  const ahead = hand === "glove" ? lerp(0.05, -0.5, shut) : 0.55 + 0.6 * shut;
  const opens = normalize(rotate(turnOfHand(frame, throws, hand), [0, 1, ahead]));
  return { gloved: hand === "glove" ? 1 : 0, opens, shut };
};

/** How the ball is held at a moment, or null while it is on its own. */
export const sampleBallHold = (
  { actors }: Pick<PlayScript, "actors">,
  ball: readonly BallSegment[],
  t: number,
): BallHold | null => {
  const i = Math.max(
    0,
    ball.findLastIndex(({ t0 }) => t0 <= t),
  );
  const [now, before] = [ball[i], ball[i - 1]];
  if (!now) return null;
  const since = t - now.t0;
  const leaves = now.kind !== "held" && before?.kind === "held" && since < SETTLES;
  const held = leaves ? before : now;
  if (held.kind !== "held") return null;
  const holder = actors.find(({ role }) => role === held.by);
  if (!holder) return null;
  const frame = sampleActor(holder, t);
  const hold = inHand(frame, holder.throws, held.hand);
  if (leaves) return { ...hold, share: 1 - smooth(since / SETTLES) };
  if (before?.kind !== "held")
    return { ...hold, share: before ? smooth(Math.min(1, Math.max(0, since / SETTLES))) : 1 };
  if (before.by !== held.by || before.hand === held.hand || since >= HAND_CHANGE)
    return { ...hold, share: 1 };
  // The same steps as `sampleBall` takes from hand to hand.
  const was = inHand(frame, holder.throws, before.hand);
  const k = smooth(since / HAND_CHANGE);
  return {
    gloved: lerp(was.gloved, hold.gloved, k),
    opens: normalize(mix(was.opens, hold.opens, k), hold.opens),
    shut: lerp(was.shut, hold.shut, k),
    share: 1,
  };
};
