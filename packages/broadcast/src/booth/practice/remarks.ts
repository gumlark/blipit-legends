import { fnv1a } from "@storage/hash";

import type { PracticeMoment } from "../writer/phrases/practice";
import { PRACTICE } from "../writer/phrases/practice";

/** What everybody has seen come of a swing. Nobody catches a ball in practice: every one lands. */
export interface PracticeSwing {
  /** "other" is nothing to talk about: a ball into a net, or a short one. */
  came: "miss" | "foul" | "grounder" | "popUp" | "hit" | "homer" | "other";
  /** How far it went, for a fair ball. */
  feet?: number | null;
  /** Farther than any before it, those of earlier visits too. */
  isLongest?: boolean;
  /** The pitches come in faster from here on. */
  faster?: boolean;
}

/** Feet. Few home runs go this far. */
const MOONSHOT = 440;
/** The longest ball so far is news only after a few others, and if it was a real drive. */
const LONGEST = { after: 5, feet: 250 } as const;
/** So many misses one after another ask for a kind word. */
const IN_A_ROW = 3;
/** One in so many of the swings that nothing special came of gets a remark. */
const ONE_IN = { homer: 2, other: 3 } as const;

/** Words that nobody has recorded yet can't be said. */
type CanSay = (text: string) => boolean;

export interface Remarks {
  welcome(): string | null;
  /**
   * To be told of every swing, heard or not, or he counts wrong. The words are only picked if
   * asked for: null for most swings, as somebody who talks after every one is soon turned off.
   */
  about(swing: PracticeSwing): () => string | null;
  /** The recording didn't come in time, so these words are still to be used. */
  unheard(text: string): void;
}

/** What Walt finds to say in one visit to the cage. Nothing is heard twice. */
export const createRemarks = (seed: number | string, canSay: CanSay): Remarks => {
  const said = new Set<string>();
  let clock = 0;
  let distances = 0;
  let misses = 0;
  let justSpoke = false;
  const roll = (sides: number) => parseInt(fnv1a(`${seed}|${++clock}`), 16) % sides;

  const draw = (moment: PracticeMoment): string | null => {
    const left = PRACTICE[moment].filter((text) => !said.has(text) && canSay(text));
    const text = left[roll(Math.max(1, left.length))] ?? null;
    if (text) said.add(text);
    return text;
  };

  /** Worth a remark every time, the best first. */
  const special = ({ came, feet, isLongest, faster }: PracticeSwing): PracticeMoment[] => {
    const far = feet ?? 0;
    const isNews = isLongest && distances >= LONGEST.after && far >= LONGEST.feet;
    if (feet) distances++;
    misses = came === "miss" ? misses + 1 : 0;
    return [
      ...(came === "homer" && far >= MOONSHOT ? (["moonshot"] as const) : []),
      ...(isNews ? (["newLongest"] as const) : []),
      ...(faster ? (["faster"] as const) : []),
      ...(misses > 0 && misses % IN_A_ROW === 0 ? (["missesInARow"] as const) : []),
    ];
  };

  const ordinary = ({ came }: PracticeSwing): string | null => {
    const isDue = roll(came === "homer" ? ONE_IN.homer : ONE_IN.other) === 0;
    return isDue && !justSpoke && came !== "other" ? draw(came) : null;
  };

  return {
    welcome: () => draw("back"),
    about(swing) {
      const moments = special(swing);
      return () => {
        let text: string | null = null;
        for (const moment of moments) text ??= draw(moment);
        text ??= ordinary(swing);
        justSpoke = text !== null;
        return text;
      };
    },
    unheard: (text) => void said.delete(text),
  };
};
