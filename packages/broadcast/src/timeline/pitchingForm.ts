import { armSlot } from "@blipit/engine";
import type { PitchingForm } from "@blipit/scene3d/motion/types";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";

/** A quarter of all pitchers never wind up, even with nobody on. */
const NEVER_WIND_UP = 0.25;

const forms = new Map<string, PitchingForm>();

/**
 * How a pitcher throws, for good: it comes from who he is and nothing else, so it is the same in
 * every game and for every pitch, and tells nobody what is coming. The slot is the one the engine
 * lets the ball go from.
 */
export const formOf = (person: string): PitchingForm => {
  let form = forms.get(person);
  if (!form) {
    const own = cosmeticFor(`form:${person}`);
    // Most are in the middle, and the odd one is really different.
    const seldom = (): number => own.next() ** 3;
    form = {
      slot: armSlot(person),
      kick: 0.1 + 0.9 * own.next() ** 1.6,
      coil: seldom(),
      hands: own.next() < 0.18 ? own.range(0.6, 1) : 0,
      follow: own.next(),
    };
    forms.set(person, form);
  }
  return form;
};

/** Whether he pitches from the stretch with nobody on base, too. */
export const neverWindsUp = (person: string): boolean =>
  cosmeticFor(`windup:${person}`).chance(NEVER_WIND_UP);

/** What he starts a pitch with when no runner makes him hurry. */
export const deliveryOf = (person: string): "pitch_windup" | "pitch_stretch" =>
  neverWindsUp(person) ? "pitch_stretch" : "pitch_windup";
