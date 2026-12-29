import type { Ruling, Situation } from "../contract";
import { countAfter } from "./rules";
import { awardFirst, onlyCount, strikeout } from "./ruling";

/**
 * https://www.mlb.com/news/mlb-new-rules-for-2023-faq
 * Count prior disengagements this PA since the last advance. A runner
 * returning safely on a third attempt is different from a completed out.
 */
export const disengagement = (
  used: number,
  result: "return" | "out" | "advance",
): "legal" | "excessDisengagement" =>
  used >= 2 && result === "return" ? "excessDisengagement" : "legal";

/** OBR 6.02(a). A balk moves even unforced runners and earns no RBI. */
export const balkAward = (now: Situation): Ruling => {
  const [first, second, third] = now.bases;
  const runs: Ruling["runs"] = [];
  if (third)
    runs.push({
      id: third.id,
      pitcher: third.pitcher,
      earned: third.earned && now.outs + now.missedOuts + (now.spared ? 1 : 0) < 3,
      battedIn: false,
    });
  return { ...onlyCount(now, now.balls, now.strikes), bases: [null, first, second], runs };
};

type Observation =
  | { kind: "legalReset" }
  | { kind: "pitcherTimer" }
  | { kind: "batterTimer" }
  | {
      kind: "balk" | "quickPitch";
      /** Judge advancement before any appeal or out beyond the awarded base. */
      play?: { ruling: Ruling; batterReachedFirst: boolean; allRunnersAdvanced: boolean };
      /** On a wild throw, outcomes beyond the protected base stand at the runner's risk. */
      beyondAward?: Pick<Ruling, "bases" | "runs" | "outs">;
    };

/**
 * Referee checkpoint for observed actions only. Null leaves play alone.
 * https://mktg.mlbstatic.com/mlb/official-information/2026-official-baseball-rules.pdf#page=93
 * https://www.mlb.com/glossary/rules/pitch-timer
 */
export const pitchingRuling = (now: Situation, observation: Observation): Ruling | null => {
  if (observation.kind === "legalReset") return null;
  const offense = now.teams[now.batting];
  const defense = now.teams[now.batting === 0 ? 1 : 0];
  if (observation.kind === "batterTimer") {
    const strike = countAfter(now, "calledStrike", false);
    return strike.ends
      ? strikeout(now, offense.batting[offense.up]!, defense.fielders.C, 0)
      : onlyCount(now, strike.balls, strike.strikes);
  }
  if (observation.kind !== "pitcherTimer") {
    const occupied = now.bases.some(Boolean);
    if (!occupied && observation.kind === "balk") return null;
    const { play, beyondAward } = observation;
    if (play?.batterReachedFirst && (!occupied || play.allRunnersAdvanced)) return play.ruling;
    if (occupied) {
      const award = balkAward(now);
      if (!beyondAward) return award;
      const { bases, runs, outs } = beyondAward;
      return { ...award, bases, runs, outs };
    }
  }

  const count = countAfter(now, "ball", false);
  if (!count.ends) return onlyCount(now, count.balls, count.strikes);
  return awardFirst(now, offense.batting[offense.up]!, defense.fielders.P, "walk");
};
