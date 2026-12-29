import type { PitchEvent } from "@feat/gameplay/context/playEvents";

const RESULTS: Record<Exclude<PitchEvent["result"], null>, string> = {
  single: "Single!",
  double: "Double!",
  triple: "Triple!",
  homerun: "Home run!",
  ground_out: "Ground out",
  fielders_choice: "Ground out",
  reached_on_error: "Safe on an error",
  double_play: "Ground out",
  fly_out: "Fly out",
  sacrifice_fly: "Fly out",
  pop_out: "Pop out",
  line_out: "Line out",
  sacrifice_bunt: "Out",
  bunt_out: "Out",
  walk: "Ball",
  strikeout: "Strike",
};

/** Seconds early or late, in the time of a real game, up to which a swing is called that. */
export const ON_TIME = 0.01;
const A_LITTLE = 0.022;
const PLAIN = 0.045;

/** In plain words. Below zero the swing came before the ball. */
export const timingWords = (off: number): string => {
  const by = Math.abs(off);
  if (by <= ON_TIME) return "Right on time";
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

export const resultWords = (event: PitchEvent): string => {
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
/** Lifting a ball means getting under it. Aiming off its middle also makes it easier to miss. */
export const RAISED: Record<Height, number> = { level: 0, lift: -0.2, low: 0.2 };

export const touchedIt = ({ outcome }: PitchEvent): boolean =>
  outcome === "foul" || outcome === "in_play";
