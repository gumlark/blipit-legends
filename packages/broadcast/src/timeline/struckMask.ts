import type { BallPath } from "@blipit/engine";

import { TICKS } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";

/** What a ball ran into on its way, and when. */
export interface Strike {
  /** Counted from the start of the path. */
  tick: number;
  /** Whose and what, such as `catcher:mask`. */
  id: string;
}
/** A path as an engine that knows about masks records it. */
export type StrikingPath = BallPath & { strikes?: readonly Strike[] };

/** Seconds the umpire takes to get over it before he signals anything. */
const UMPIRE_CLEAR = 1;
/** Seconds until a catcher has his mask straight again. */
const CATCHER_CLEAR = 1.7;

export interface Felt {
  by: "C" | "ump_plate";
  until: number;
}

/**
 * Whoever gets a foul tip on the mask feels it: the head goes back, a shake, and on with the game.
 * Returns who got it, and until when it keeps them busy, or null.
 */
export const feelStrikes = (
  draft: ScriptDraft,
  { strikes = [] }: StrikingPath,
  contactAt: number,
): Felt | null => {
  let felt: Felt | null = null;
  for (const { tick, id } of strikes) {
    const t = contactAt + tick / TICKS;
    const catchers = id === "catcher:mask";
    if (!catchers && id !== "umpire:mask") continue;
    const actor = draft.get(catchers ? "C" : "ump_plate");
    const { at } = actor.where(t);
    draft.sound(t, "mask", [at[0], catchers ? 1 : 1.3, at[1]], 0.8);
    if (!catchers) {
      actor.sync({ motion: "umpire_masked", marker: "contact", at: t, then: "umpire_ready" });
      felt = { by: "ump_plate", until: t + UMPIRE_CLEAR };
    }
    // One who is after the ball already has no time for it.
    else if (actor.crouchedSince !== null) {
      actor.sync({ motion: "catcher_masked", marker: "contact", at: t, then: "catcher_crouch" });
      felt = { by: "C", until: t + CATCHER_CLEAR };
    }
  }
  return felt;
};
