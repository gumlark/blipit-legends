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
  if (event.result === "homerun") return "Home run!";
  if (event.outcome === "in_play") {
    const angle = event.recorded?.launch?.angle ?? 0;
    return SHAPES.find(({ below }) => angle < below)!.words;
  }
  if (event.outcome === "foul") return "Foul ball";
  if (event.outcome === "swinging_strike" || event.swung) return missWords(event);
  return event.outcome === "ball" || event.result === "walk"
    ? "Good eye, that was a ball"
    : "That one was a strike";
};

/** What was thrown, for after it went by or was swung at. */
export const pitchWords = ({ recorded }: PitchEvent): string =>
  recorded ? `${pitchName(recorded.flight.kind)}, ${milesPerHour(recorded.flight.speed)} mph` : "";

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
/**
 * Lifting a ball means getting a little under it. These are small on purpose: the bat is not much
 * thicker than the ball, so more would pop it up or miss it.
 */
export const RAISED: Record<Height, number> = { level: 0.03, lift: -0.02, low: 0.12 };

/** Why a swing that was on time didn't hit the ball well. */
export const whyNot = (event: PitchEvent): string => {
  const angle = event.recorded?.launch?.angle;
  if (angle === undefined || isSolid(event)) return "";
  if (angle > SOLID.high) return "Got under it";
  return angle < SOLID.low ? "On top of it" : "";
};

/** How a swing was read, for a player to see that the flick got through. */
export const readAs = (height: Height): string =>
  ({ lift: "Swung up", level: "", low: "Swung down" })[height];

/** What a flick of the finger, `up` pixels long, asks for. A shorter one is still a tap. */
export const flicked = (up: number): Height | null =>
  Math.abs(up) < FLICK ? null : up > 0 ? "lift" : "low";
const FLICK = 14;

export const touchedIt = ({ outcome }: PitchEvent): boolean =>
  outcome === "foul" || outcome === "in_play";

/** Metres a second and degrees of a ball that was hit well, wherever it went. */
const SOLID = { speed: 34, low: 3, high: 45 } as const;
export const isSolid = ({ outcome, recorded }: PitchEvent): boolean => {
  const launch = recorded?.launch;
  if (outcome !== "in_play" || !launch) return false;
  return launch.speed >= SOLID.speed && launch.angle >= SOLID.low && launch.angle <= SOLID.high;
};
