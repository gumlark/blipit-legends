import { advance, type BatPhysics, type Game, type Phase } from "@blipit/engine";
import type { PitchNote } from "@feat/gameplay/context/engine";
import type { State } from "@feat/gameplay/context/gameStateTypes";

import { milesPerHour, type Play } from "./play";
import { nameOf } from "./teams";

export type NextSwing = Extract<Phase, { at: "plate" }>["swing"];

/** From a pause between two pitches to the plate takes fewer steps than this. */
const MOST_STEPS = 8;

/**
 * What the batter is going to do with the next pitch. The engine doesn't report it, but a game
 * always goes on the same way, so a copy that is thrown away can be asked.
 */
export const nextSwing = (game: Game, physics?: BatPhysics): NextSwing | null => {
  let copy = game;
  for (let step = 0; step < MOST_STEPS; step++) {
    if (copy.phase.at === "plate") return copy.phase.swing;
    // A throw to a base or a walk can end this play before any delivery.
    if (copy.open || copy.phase.at === "final" || copy.phase.at === "dead") return null;
    copy = advance(copy, { physics, until: "phase" }).game;
  }
  return null;
};

const swingOf = (
  swing: NextSwing | null,
  arrives: number,
  check: Play["check"],
): PitchNote["swing"] => {
  if (!swing?.swing) return null;
  if (swing.swing === "bunt") return { bunt: true };
  const lateMs = Math.round((swing.at - arrives) * 1000);
  const { aim } = swing;
  return { bunt: false, lateMs, aim, ...(check && { checked: check.went ? "went" : "held" }) };
};

/** Only a delivery produces a note. */
export const pitchNote = (
  { pitch, call, check, tip, over }: Play,
  before: State,
  swing: NextSwing | null,
): PitchNote | null => {
  if (!pitch) return null;
  const { flight } = pitch;
  const { launch } = over;
  return {
    pitchKey: before.pitchKey,
    batter: nameOf(before, over.batting, over.batter),
    pitch: flight.kind,
    milesPerHour: milesPerHour(flight.speed),
    seen: flight.seen,
    crossed: flight.spot,
    swing: swingOf(swing, flight.arrives, check),
    result: tip ? "foulTip" : (call ?? "inPlay"),
    offTheBat: launch && {
      milesPerHour: milesPerHour(launch.speed),
      degreesUp: Math.round(launch.angle),
    },
  };
};
