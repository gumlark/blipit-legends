import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { ON_TIME } from "./ladder";

const GROUNDER = "Ground ball";
const CAUGHT = "Caught";
/** Nobody runs in practice, so a play that would have been close is just a ball on the ground. */
const RESULTS: Record<Exclude<PitchEvent["result"], null>, string> = {
  single: "Base hit!",
  double: "Extra bases!",
  triple: "Extra bases!",
  homerun: "Home run!",
  ground_out: GROUNDER,
  fielders_choice: GROUNDER,
  reached_on_error: GROUNDER,
  double_play: GROUNDER,
  fly_out: CAUGHT,
  sacrifice_fly: CAUGHT,
  pop_out: "Popped it up",
  line_out: "Lined to a fielder",
  sacrifice_bunt: GROUNDER,
  bunt_out: GROUNDER,
  walk: "Ball",
  strikeout: "Strike",
};

const A_LITTLE = 0.014;
const PLAIN = 0.03;

/** In plain words. Below zero the swing came before the ball. */
export const timingWords = (off: number): string => {
  const by = Math.abs(off);
  if (by <= ON_TIME) return "Perfect";
  const side = off < 0 ? "early" : "late";
  if (by <= A_LITTLE) return `A little ${side}`;
  return by <= PLAIN ? (off < 0 ? "Early" : "Late") : `Much too ${side}`;
};

/** Why a swing that was on time still missed. */
const missWords = (event: PitchEvent): string => {
  const { swing, flight } = event.recorded!;
  if (swing.swing !== true || Math.abs(swing.at - flight.arrives) > A_LITTLE) return "Missed";
  return swing.aim.y > flight.spot.y ? "Swung over it" : "Swung under it";
};

export const resultWords = (
  event: PitchEvent,
  stopped: "screen" | "cage" | null = null,
): string => {
  if (stopped === "screen") return "Off the screen";
  if (stopped && event.outcome === "in_play") return "Into the cage";
  if (event.result) return RESULTS[event.result];
  if (event.outcome === "foul") return "Foul ball";
  if (event.outcome === "swinging_strike") return missWords(event);
  return event.outcome === "ball" ? "Good eye, that was a ball" : "That one was a strike";
};

export type Height = "lift" | "level" | "low";
export const HEIGHTS: readonly { value: Height; label: string }[] = [
  { value: "lift", label: "Lift" },
  { value: "level", label: "Level" },
  { value: "low", label: "Low" },
];
/**
 * Lifting a ball means getting a little under it. These are small on purpose: the bat is not much
 * thicker than the ball, so more would pop it up or miss it.
 */
export const RAISED: Record<Height, number> = { level: 0.03, lift: -0.02, low: 0.12 };

/** What a flick of the finger, `up` pixels long, asks for. A shorter one is still a tap. */
export const flicked = (up: number): Height | null =>
  Math.abs(up) < FLICK ? null : up > 0 ? "lift" : "low";
const FLICK = 14;

export const touchedIt = ({ outcome }: PitchEvent): boolean =>
  outcome === "foul" || outcome === "in_play";
