import type { Vec3 } from "@blipit/scene3d/field/geometry";

import type { ScriptDraft } from "./scriptDraft";

/** Seconds from the hand to the plate of the hardest pitch there is, and of a slow curve. */
const FLIGHT = { hardest: 0.38, slowest: 0.54 };
/** How loud each is, from the slowest pitch to the hardest. The crack of the bat is at 0.9 or so. */
const HISS = { from: 0.28, to: 0.6 };
const EFFORT = { from: 0.25, to: 0.45 };
/** A pitcher lets his breath go just before the ball. */
const BREATH_FIRST = 0.05;
/** Where the ball is as it is heard best. */
const BY_THE_PLATE: Vec3 = [0, 0.9, 0];

const between = ({ from, to }: { from: number; to: number }, share: number): number =>
  from + (to - from) * share;

/** The pitcher's effort, and the ball coming in: the harder it is thrown, the louder and shorter. */
export const pitchSounds = (
  draft: ScriptDraft,
  { release, from, meets }: { release: number; from: Vec3; meets: number },
): void => {
  const seconds = meets - release;
  const share = (FLIGHT.slowest - seconds) / (FLIGHT.slowest - FLIGHT.hardest);
  const hard = Math.min(1, Math.max(0, share));
  draft.sound(Math.max(0, release - BREATH_FIRST), "pitch_effort", from, between(EFFORT, hard));
  const gain = between(HISS, hard);
  draft.cue({ t: release, kind: "sound", sound: "pitch_hiss", at: BY_THE_PLATE, gain, seconds });
};
