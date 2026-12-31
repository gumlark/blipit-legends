import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

/** Seconds after contact in which he comes up out of his crouch, and then goes for his mask. */
const RISES = 0.3;
const TAKES = 0.75;
/** Seconds after contact by which he has it off, or leaves it on. */
const BY = 5;
/** Seconds before and after he takes it in which that arm is not free to signal. */
const BUSY = [0.5, 0.75] as const;
/** How far the arm's movement reaches on either side. */
const ARM = { off: 0.75, on: 1.5 } as const;
/** Long enough ago for it to hang from his hand as a play begins. */
const LONG_AGO = -3;
/** Seconds before he is back at his post that he has it on, and at least from the cut to that. */
const ON_THE_WAY = 0.35;
const AT_LEAST = 2.2;

/** Seconds from having it on to being ready for a pitch. */
export const SET_AGAIN = 0.8;

const isSignal = (motion: string): boolean =>
  motion.startsWith("umpire_") && motion !== "umpire_ready";

/** With the ball in play the plate umpire stands up: he has to see all of the field. */
export const riseForPlay = (draft: ScriptDraft, contactAt: number): void => {
  draft.actors.get("ump_plate")?.loop("stand", contactAt + RISES);
};

/**
 * … and takes his mask off with the left hand, as umpires learn to: the right one stays free to
 * signal, and he keeps the mask with him. Never in the middle of a signal.
 */
export const takeOffUmpiresMask = (draft: ScriptDraft, liveAt: number, over: number): void => {
  const umpire = draft.actors.get("ump_plate");
  if (!umpire || umpire.track.headgear) return;
  const signals = umpire.track.segments.filter(({ motion }) => isSignal(motion));
  const until = Math.min(liveAt + BY, over - BUSY[1]);
  for (let t = liveAt + TAKES; t <= until; t += 0.05) {
    if (signals.some(({ t0, t1 }) => t0 < t + BUSY[1] && t1 > t - BUSY[0])) continue;
    umpire.track.headgear = { taken: t, hand: "glove" };
    umpire.reach("glove", t, null, ARM.off, "mask_off");
    return;
  }
};

/**
 * He still has it in his hand from the last play, and puts it on as he gets back to his post at
 * `back`. Returns when he is ready, or null if that is later than `ready`: then he keeps it off.
 */
export const putOnUmpiresMask = (
  umpire: ActorDraft,
  { back, ready }: { back: number; ready: number },
): number | null => {
  const { track } = umpire;
  track.headgear = { taken: LONG_AGO, hand: "glove" };
  const on = Math.max(back - ON_THE_WAY, AT_LEAST);
  if (on + SET_AGAIN > ready) return null;
  track.headgear.on = on;
  umpire.reach("glove", on, null, ARM.on, "mask_on");
  return on + SET_AGAIN;
};
