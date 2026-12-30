import type { PracticeBoard } from "@blipit/scene3d/renderer/types";

import type { Outcome } from "./battingRound";
import type { Landing } from "./landing";
import { resultWords } from "./words";

/** What was done since practice began. It is no part of anybody's stats. */
export interface Tally {
  swings: number;
  /** Fouls too. */
  touched: number;
  homers: number;
  /** Feet, home runs too; 0 before the first fair ball. */
  longest: number;
  last: { words: string; feet: number | null; mph: number | null } | null;
}

export const NOTHING: Tally = { swings: 0, touched: 0, homers: 0, longest: 0, last: null };

const MPH = 2.23694;
const PENDING = "Watch it";

/** The bat met the ball or missed it. A ball that was hit keeps its secret until `withResult`. */
export const withSwing = (tally: Tally, { event, touched, stopped }: Outcome): Tally => ({
  ...tally,
  swings: tally.swings + 1,
  touched: tally.touched + (touched ? 1 : 0),
  last: { words: touched ? PENDING : resultWords(event, stopped), feet: null, mph: null },
});

/** Farther than any before it. A foul doesn't count. */
export const isFarthest = (
  { longest }: Tally,
  { outcome }: Outcome["event"],
  landing: Landing | null,
): boolean => landing !== null && outcome === "in_play" && landing.feet > longest;

/** Everybody has seen where the hit went. */
export const withResult = (
  tally: Tally,
  { event, stopped }: Outcome,
  landing: Landing | null,
): Tally => {
  const speed = event.recorded?.launch?.speed ?? null;
  const feet = landing?.feet ?? null;
  return {
    ...tally,
    homers: tally.homers + (landing && event.result === "homerun" ? 1 : 0),
    longest: isFarthest(tally, event, landing) ? landing!.feet : tally.longest,
    last: {
      words: resultWords(event, stopped),
      feet,
      mph: speed === null ? null : Math.round(speed * MPH),
    },
  };
};

/** For a hit that nobody will see come down any more. */
export const withoutPending = (tally: Tally): Tally =>
  tally.last?.words === PENDING ? { ...tally, last: null } : tally;

export const boardOf = ({ swings, touched, homers, longest, last }: Tally): PracticeBoard => ({
  title: "Batting practice",
  big: last
    ? { label: "Last swing", value: last.feet === null ? last.words : `${last.feet} ft` }
    : { label: "Now", value: "Swing away" },
  small: last?.mph ? `${last.mph} mph off the bat` : undefined,
  totals: [
    { label: "Swings", value: String(swings) },
    { label: "Contact", value: String(touched) },
    { label: "Home runs", value: String(homers) },
    { label: "Farthest", value: longest ? `${longest} ft` : "-" },
  ],
});
