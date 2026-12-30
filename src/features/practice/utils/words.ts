import { pitchName } from "@feat/gameplay/constants/pitchTypes";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { milesPerHour } from "@feat/gameplay/engineAdapter/play";

import { LEVELS, ON_TIME, speedOf } from "./ladder";

/** How a ball left the bat, in degrees, for want of anybody to catch it. */
const SHAPES = [
  { below: 4, words: "Ground ball" },
  { below: 25, words: "Line drive" },
  { below: 50, words: "Fly ball" },
  { below: Infinity, words: "Pop-up" },
] as const;

/** Degrees from straight ahead up to which a ball goes to center field. */
const CENTER = 15;
const fieldOf = (spray: number): string =>
  Math.abs(spray) <= CENTER ? "to center" : spray < 0 ? "to left" : "to right";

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

/** Of half the strike zone's height. Any less, and it wasn't the height that he misjudged. */
const READ = 0.1;
/** Why a swing that was on time still missed. */
const missWords = (event: PitchEvent): string => {
  const { swing, flight } = event.recorded!;
  if (swing.swing !== true || Math.abs(swing.at - flight.arrives) > A_LITTLE) return "Missed";
  const over = swing.aim.y - RAISED - flight.spot.y;
  if (Math.abs(over) < READ) return "Missed";
  return over > 0 ? "Swung over it" : "Swung under it";
};

export const resultWords = (
  event: PitchEvent,
  stopped: "screen" | "cage" | null = null,
): string => {
  if (stopped === "screen") return "Off the screen";
  if (stopped && event.outcome === "in_play") return "Into the cage";
  if (event.result === "homerun") return "Home run!";
  if (event.outcome === "in_play") {
    const { angle = 0, spray = 0 } = event.recorded?.launch ?? {};
    return `${SHAPES.find(({ below }) => angle < below)!.words} ${fieldOf(spray)}`;
  }
  if (event.outcome === "foul") return "Foul ball";
  if (event.outcome === "swinging_strike" || event.swung) return missWords(event);
  return event.outcome === "ball" || event.result === "walk"
    ? "Good eye, that was a ball"
    : "That one was a strike";
};

/** What was thrown, for after it went by or was swung at. */
export const pitchWords = ({ recorded }: PitchEvent): string =>
  recorded
    ? `${recorded.flight.forced ? "Real throw: " : ""}${pitchName(recorded.flight.kind)}, ${milesPerHour(recorded.flight.speed)} mph`
    : "";

/** How fast it came off the bat, fouls too. */
export const hitWords = ({ recorded }: PitchEvent): string =>
  recorded?.launch ? `${milesPerHour(recorded.launch.speed)} mph off the bat` : "";

export const SPEED_WORDS = {
  slow: "Slow pitches",
  medium: "Medium pitches",
  fast: "Fast pitches",
  real: "Real game speed",
} as const;

export const LEVEL_OPTIONS = Array.from({ length: LEVELS }, (_, level) => ({
  value: level,
  label: `${level + 1} of ${LEVELS}, ${SPEED_WORDS[speedOf(level)].toLowerCase()}`,
}));

export type Height = "lift" | "level" | "low";
export const HEIGHTS: readonly { value: Height; label: string; detail: string }[] = [
  { value: "lift", label: "Up", detail: "Fly balls and home runs" },
  { value: "level", label: "Straight", detail: "A normal swing" },
  { value: "low", label: "Down", detail: "Grounders and low line drives" },
];
/** Degrees that an uppercut climbs more steeply than a level swing, and a chop less, at most. */
export const LOFT: Record<Height, number> = { lift: 5, level: 0, low: -10 };
/** The bat goes a little over the middle of the ball. Under it, every good swing would be a pop-up. */
export const RAISED = 0.03;

/** Why a swing that was on time didn't hit the ball well. */
export const whyNot = (event: PitchEvent): string => {
  const angle = event.recorded?.launch?.angle;
  if (angle === undefined || isSolid(event)) return "";
  if (angle > SOLID.high) return "Got under it";
  return angle < SOLID.low ? "On top of it" : "";
};

/** How a swing was read, for a player to see that the flick got through. */
export const readAs = (loft: number): string =>
  loft === 0 ? "" : loft > 0 ? "Swung up" : "Swung down";

/** How far a finger has to go for a flick at all, and for all that one can do, in pixels. */
const FLICK = { least: 14, most: 70 } as const;

/** What a flick `up` pixels long asks of the swing, in degrees. A short one is still a tap. */
export const flicked = (up: number): number | null => {
  const far = Math.abs(up);
  if (far < FLICK.least) return null;
  // The shortest one is worth something already, so that it never turns into a level swing.
  const share = Math.min(1, Math.max(0.01, (far - FLICK.least) / (FLICK.most - FLICK.least)));
  return share * (up > 0 ? LOFT.lift : LOFT.low);
};

export const touchedIt = ({ outcome }: PitchEvent): boolean =>
  outcome === "foul" || outcome === "in_play";

/** Metres a second and degrees of a ball that was hit well, wherever it went. */
const SOLID = { speed: 34, low: 3, high: 45 } as const;
export const isSolid = ({ outcome, recorded }: PitchEvent): boolean => {
  const launch = recorded?.launch;
  if (outcome !== "in_play" || !launch) return false;
  return launch.speed >= SOLID.speed && launch.angle >= SOLID.low && launch.angle <= SOLID.high;
};
