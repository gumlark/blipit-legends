import type { EventOf } from "@blipit/engine";
import type { ManagerCall } from "@feat/gameplay/context/gameStateTypes";

import { hitOf } from "./history";
import type { Play } from "./play";

/*
 * Tells the person who manages what they decided and what then happened. An order isn't an
 * outcome, so nothing is said until the play is over.
 */

/** The decisions that are followed up: one for the side at bat and one for the side in the field. */
export const callOf = ({ kind, by, value }: EventOf<"decided">): ManagerCall | null => {
  if (by === "computer" || (kind !== "steal" && kind !== "intentionalWalk")) return null;
  if (by === "timeout") return { kind, answer: "late" };
  return { kind, answer: value === "go" || value === "walk" ? "yes" : "no" };
};

const pickoffResult = {
  out: "The pitcher picked a runner off.",
  return: "The pitcher threw to a base first.",
  advance: "A runner moved up on the pitcher's throw.",
  excessDisengagement: "A runner moved up because the pitcher threw over too often.",
};

const pitchResult = ({ call, over }: Play): string => {
  const { ruling, batter, pickoff } = over;
  if (pickoff) return pickoffResult[pickoff.result];
  if (ruling.outs.length === 2) return "It was a double play.";
  if (ruling.outs.some(({ id }) => id === batter)) return "The batter is out.";
  if (ruling.batter === "strikeout")
    return "The batter struck out, but the ball got away and the batter reached base.";
  if (ruling.batter === null && ruling.outs.length > 0) return "A runner was thrown out.";
  if (call === "ball")
    return ruling.batter === "walk" ? "The batter walked." : "The pitch was a ball.";
  if (call === "hitBatter") return "The pitch hit the batter.";
  if (call === "foul") return "The pitch was hit foul.";
  if (ruling.batter === "homeRun") return "The batter hit a home run.";
  if (call === "inPlay")
    return hitOf(ruling.batter) === undefined
      ? "The batter reached base."
      : "The batter got a hit.";
  return "The pitch was a strike.";
};

const stealResult = (play: Play): string => {
  const { call, over } = play;
  const { steal, pickoff, away } = over;
  if (steal)
    return steal.safe
      ? "It worked: the runner is safe."
      : "It didn't work: the runner was caught and is out.";
  if (pickoff?.result === "out") return "It didn't work: the pitcher picked the runner off.";
  if (pickoff?.result === "return") return "The runner went back to the base.";
  if (pickoff?.result === "excessDisengagement")
    return "The runner moved up because the pitcher threw over too often.";
  if (pickoff) return "The runner moved up on the pitcher's throw instead.";
  if (call === "inPlay") return "The batter hit the ball, so it didn't count as a steal.";
  if (call === "foul") return "The ball went foul, so the runner went back.";
  if (away) return "The pitch got away, so it didn't count as a steal.";
  return `${pitchResult(play)} It didn't count as a steal.`;
};

/**
 * Whether this play answers the question. A runner who still has the sign isn't done, and pitching
 * to a batter turns out well or badly only when the turn at bat ends, or the inning does.
 */
export const isSettled = (
  { kind, answer }: ManagerCall,
  { over }: Play,
  { signOn, sidesChanged }: { signOn: boolean; sidesChanged: boolean },
): boolean => {
  if (kind === "steal") return !signOn;
  return answer === "yes" || over.ruling.batter !== null || sidesChanged;
};

export const resultOf = (
  { kind, answer }: ManagerCall,
  play: Play,
  { sidesChanged = false } = {},
): string => {
  if (kind === "steal") {
    if (answer === "yes") return `Your call: steal. ${stealResult(play)}`;
    const told = answer === "late" ? "Time ran out, so no steal." : "Your call: no steal.";
    return `${told} ${pitchResult(play)}`;
  }
  if (answer === "yes") return "Your call: intentional walk. The batter is on first base.";
  const told =
    answer === "late"
      ? "Time ran out, so your pitcher faced the batter."
      : "Your call: pitch to the batter.";
  const ended = sidesChanged ? " That ended the inning." : "";
  return `${told} ${pitchResult(play)}${ended}`;
};
