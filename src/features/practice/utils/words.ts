import { pitchName } from "@feat/gameplay/constants/pitchTypes";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { milesPerHour } from "@feat/gameplay/engineAdapter/play";

import type { Outcome } from "./battingRound";
import { type Contact, contactOf } from "./contact";
import { LEVELS, ON_TIME, speedOf } from "./ladder";
import type { Plan } from "./plan";

/** How a ball left the bat, in degrees, for want of anybody to catch it. */
export const SHAPES = [
  { below: 4, words: "Ground ball" },
  { below: 25, words: "Line drive" },
  { below: 50, words: "Fly ball" },
  { below: Infinity, words: "Pop-up" },
] as const;

/** Degrees up to which a hit is a grounder or a line drive, and bounces on. */
const BOUNCES_BELOW = 25;

/** Degrees from straight ahead up to which a ball goes to center field. */
const CENTER = 15;
const fieldOf = (spray: number): string =>
  Math.abs(spray) <= CENTER ? "to center" : spray < 0 ? "to left" : "to right";

const A_LITTLE = 0.014;
const PLAIN = 0.03;

/** In plain words. Below zero the swing came before the ball. */
export const timingWords = (off: number): string => {
  const by = Math.abs(off);
  if (by <= ON_TIME) return "Right on time";
  const side = off < 0 ? "early" : "late";
  if (by <= A_LITTLE) return `A little ${side}`;
  return by <= PLAIN ? (off < 0 ? "Early" : "Late") : `Much too ${side}`;
};

/** Of half the strike zone's height. Any less, and it wasn't the height that he misjudged. */
const READ = 0.1;
/** Why a swing that was on time still missed. */
const missedBy = ({ recorded }: PitchEvent): string => {
  if (recorded?.swing.swing !== true) return "missed it";
  const over = recorded.swing.aim.y - RAISED - recorded.flight.spot.y;
  if (Math.abs(over) < READ) return "missed it";
  return over > 0 ? "over the ball" : "under the ball";
};

const faultOf = ({ height, wood }: Contact): string | null => {
  if (height === "under") return "under the ball";
  if (height === "top") return "on top of the ball";
  if (wood === "sweet") return null;
  return wood === "end" ? "off the end of the bat" : "off the handle";
};

/** On time, on the middle of the ball, with the best part of the bat, and it went that way too. */
export const isPerfect = (event: PitchEvent, off: number): boolean => {
  const contact = contactOf(event);
  return Math.abs(off) <= ON_TIME && !!contact && !faultOf(contact) && isSolid(event);
};

/** Both halves of a swing in one line: when the bat came, and where it met the ball. */
export const swingWords = (event: PitchEvent, off: number): string => {
  if (isPerfect(event, off)) return "Perfect";
  const isOnTime = Math.abs(off) <= ON_TIME;
  const when = timingWords(off);
  // A swing at the wrong time says enough about a miss.
  if (!touchedIt(event)) return isOnTime ? `${when}, but ${missedBy(event)}` : when;
  const contact = contactOf(event);
  const fault = contact ? faultOf(contact) : "barely touched it";
  if (fault) return `${when}, ${isOnTime ? "but" : "and"} ${fault}`;
  if (isOnTime) return "Good contact";
  return isSolid(event) ? `${when}, but hit well` : when;
};

export const resultWords = (
  event: PitchEvent,
  stopped: "screen" | "cage" | null = null,
): string => {
  if (event.recorded?.call === "hitBatter") return "That one hit you";
  if (stopped === "screen") return "Off the screen";
  if (stopped && event.outcome === "in_play") return "Into the cage";
  if (event.result === "homerun") return "Home run!";
  if (event.outcome === "in_play") {
    const { angle = 0, spray = 0 } = event.recorded?.launch ?? {};
    return `${SHAPES.find(({ below }) => angle < below)!.words} ${fieldOf(spray)}`;
  }
  if (event.outcome === "foul") return "Foul ball";
  if (event.outcome === "swinging_strike" || event.swung) return "Missed";
  return event.outcome === "ball" || event.result === "walk"
    ? "Good eye, that was a ball"
    : "That one was a strike";
};

export const PLAN_WORDS: Record<Plan, string> = {
  bunt: "Bunt",
  protect: "Protect",
  power: "Power",
};

/** What the picture says while a plan stands. */
export const planNews = (plan: Plan): string =>
  plan === "bunt"
    ? "Bunt. Tap as the ball gets there"
    : plan === "protect"
      ? "Protect. Tap for a short swing"
      : "Power. Tap for a big swing";

/** What came of a bunt, or of letting it be. */
export const buntWords = ({ event, buntOff = null, stopped }: Outcome): string => {
  if (buntOff === null) return `You pulled the bat back. ${resultWords(event, stopped)}`;
  if (event.recorded?.swing.swing !== "bunt")
    return `Too ${buntOff < 0 ? "early" : "late"} to bunt`;
  if (event.outcome === "foul") return "Bunted foul";
  return touchedIt(event) ? "Bunt is down" : "Missed the bunt";
};

/** What was thrown, for after it went by or was swung at. A slower picture still shows a real pitch. */
export const pitchWords = ({ recorded }: PitchEvent, isSlowed: boolean): string => {
  if (!recorded) return "";
  const { kind, speed } = recorded.flight;
  return `${pitchName(kind)}, ${milesPerHour(speed)} mph${isSlowed ? " at full speed" : ""}`;
};

/** How far a fair ball went through the air. What it rolls after that doesn't count. */
export const distanceWords = ({ result, recorded }: PitchEvent, feet: number): string => {
  if (result === "homerun") return `${feet} feet`;
  const isLow = (recorded?.launch?.angle ?? 0) < BOUNCES_BELOW;
  return `${isLow ? "First bounce" : "Landed"} at ${feet} feet`;
};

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
/** The bat aims a little under the ball by itself. This takes some of it back, or every good swing
 * would be a pop-up. */
export const RAISED = 0.005;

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
