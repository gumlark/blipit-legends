import { fnv1a } from "@storage/hash";

import type { PracticeMoment } from "../writer/phrases/practice";
import { PRACTICE } from "../writer/phrases/practice";

/** What everybody has seen come of a swing. Nobody catches a ball in practice: every one lands. */
export interface PracticeSwing {
  /** "other" is nothing to talk about: a ball into a net, or a short one. */
  came: "miss" | "foul" | "grounder" | "popUp" | "hit" | "homer" | "other";
  /** How far it went, for a fair ball. */
  feet?: number | null;
  /** Miles an hour off the bat. */
  mph?: number | null;
  /** Farther than any before it, those of earlier visits too. */
  isLongest?: boolean;
  /** The pitches come in faster from here on. */
  faster?: boolean;
}

/** Feet. Few home runs go this far. */
const MOONSHOT = 440;
/** The longest ball so far is news only after a few others, and if it was a real drive. */
const LONGEST = { after: 5, feet: 250 } as const;
/** A hit that goes this far or leaves the bat this fast gets a remark every time, as a homer does. */
const CRUSHED = { feet: 330, mph: 100 } as const;
/** So many one after another are news, and again after every three more, in the words for `many`. */
const MISSES = { first: 3, many: 6 } as const;
/** Three good ones often bring faster pitches, and that is news of its own. */
const HITS = { first: 4, many: 7 } as const;
const AGAIN_AFTER = 3;
/**
 * In four, how many of the other swings get a remark: about every other one in all. Two in a row are
 * rarer, but strictly taking turns would sound like a machine.
 */
const IN_FOUR = { afterSilence: 3, afterRemark: 1 } as const;

/** Words that nobody has recorded yet can't be said. */
type CanSay = (text: string) => boolean;
/** They can still be shown, for whoever reads along, when none of the recorded ones can be had. */
type CanShow = () => boolean;

export interface Remarks {
  /** For somebody who is `back`, or new here. */
  welcome(isBack: boolean): string | null;
  /**
   * To be told of every swing, heard or not, or he counts wrong. The words are only picked if
   * asked for: null for many swings, as somebody who talks after every one is soon turned off.
   */
  about(swing: PracticeSwing): () => string | null;
  /** The recording didn't come in time, so these words are still to be used. */
  unheard(text: string): void;
  /** What he will say about the next great hits. Those should never go without for a slow network. */
  ahead(): string[];
}

/** What can be said of a great hit. Of each group the first one with words left will be used. */
const GREAT = [["homer"], ["crushed", "hit"], ["moonshot"], ["newLongest"], ["faster"]] as const;

const isStreak = (length: number, { first, many }: { first: number; many: number }): boolean =>
  length === first || (length >= many && (length - many) % AGAIN_AFTER === 0);

/**
 * What Walt finds to say in one visit to the cage. Nothing is heard twice, except about a great hit
 * once there are no other words left for one.
 */
export const createRemarks = (
  seed: number | string,
  canSay: CanSay,
  canShow: CanShow = () => false,
): Remarks => {
  const said = new Set<string>();
  let clock = 0;
  let distances = 0;
  let misses = 0;
  let hits = 0;
  let justSpoke = false;
  /** What he will say about the next great hit, so that it can be fetched before there is one. */
  const upNext = new Map<PracticeMoment, string>();
  const roll = (sides: number) => parseInt(fnv1a(`${seed}|${++clock}`), 16) % sides;

  const leftOf = (moment: PracticeMoment): readonly string[] => {
    const left = PRACTICE[moment].filter((text) => !said.has(text));
    const recorded = left.filter(canSay);
    return recorded.length === 0 && canShow() ? left : recorded;
  };

  const draw = (moment: PracticeMoment): string | null => {
    const left: readonly string[] = leftOf(moment);
    const next = upNext.get(moment);
    upNext.delete(moment);
    const text =
      next && left.includes(next) ? next : (left[roll(Math.max(1, left.length))] ?? null);
    if (text) said.add(text);
    return text;
  };

  /** One of these that was said already, the one that was heard the longest ago. */
  const repeat = (moments: readonly PracticeMoment[]): string | null => {
    const lines = moments.flatMap((moment): readonly string[] => PRACTICE[moment]);
    const text =
      [...said].slice(0, -1).find((one) => lines.includes(one) && (canSay(one) || canShow())) ??
      null;
    // It was heard just now, so it goes to the end.
    if (text) said.delete(text);
    if (text) said.add(text);
    return text;
  };

  /** What a great hit is called, or null for any other swing. */
  const greatHit = ({ came, feet, mph }: PracticeSwing): PracticeMoment[] | null => {
    if (came === "homer") return ["homer"];
    const isCrushed = (feet ?? 0) >= CRUSHED.feet || (mph ?? 0) >= CRUSHED.mph;
    return came === "hit" && isCrushed ? ["crushed", "hit"] : null;
  };

  /** Worth a remark every time, the best first. */
  const special = ({ came, feet, isLongest, faster }: PracticeSwing): PracticeMoment[] => {
    const far = feet ?? 0;
    const isNews = isLongest && distances >= LONGEST.after && far >= LONGEST.feet;
    if (feet) distances++;
    misses = came === "miss" ? misses + 1 : 0;
    hits = came === "hit" || came === "homer" ? hits + 1 : 0;
    return [
      ...(came === "homer" && far >= MOONSHOT ? (["moonshot"] as const) : []),
      ...(isNews ? (["newLongest"] as const) : []),
      ...(isStreak(hits, HITS) ? ([hits < HITS.many ? "hitsInARow" : "manyHits"] as const) : []),
      ...(faster ? (["faster"] as const) : []),
      ...(isStreak(misses, MISSES) && misses >= MISSES.many ? (["manyMisses"] as const) : []),
      ...(isStreak(misses, MISSES) ? (["missesInARow"] as const) : []),
    ];
  };

  const ordinary = ({ came }: PracticeSwing): string | null => {
    const isDue = roll(4) < (justSpoke ? IN_FOUR.afterRemark : IN_FOUR.afterSilence);
    return isDue && came !== "other" ? draw(came) : null;
  };

  return {
    welcome: (isBack) => draw(isBack ? "back" : "hello"),
    about(swing) {
      const moments = special(swing);
      return () => {
        let text: string | null = null;
        const great = greatHit(swing);
        for (const moment of [...moments, ...(great ?? [])]) text ??= draw(moment);
        text ??= great ? repeat(great) : ordinary(swing);
        justSpoke = text !== null;
        return text;
      };
    },
    unheard: (text) => void said.delete(text),
    ahead() {
      return GREAT.flatMap((moments) => {
        for (const moment of moments) {
          const left = leftOf(moment);
          const known = left.find((text) => text === upNext.get(moment));
          const text = known ?? left[roll(Math.max(1, left.length))];
          if (!text) continue;
          upNext.set(moment, text);
          return [text];
        }
        return [];
      });
    },
  };
};
