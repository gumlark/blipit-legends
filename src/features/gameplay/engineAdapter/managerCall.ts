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

const pitchResult = ({ call, over }: Play): string => {
  const { ruling, batter, pickoff } = over;
  if (pickoff) return "The pitcher threw to a base first.";
  if (ruling.outs.some(({ id }) => id === batter)) return "The batter is out.";
  if (call === "ball")
    return ruling.batter === "walk" ? "The batter walked." : "The pitch was a ball.";
  if (call === "hitBatter") return "The pitch hit the batter.";
  if (call === "foul") return "The pitch was hit foul.";
  if (call === "inPlay")
    return hitOf(ruling.batter) === undefined
      ? "The batter reached base."
      : "The batter got a hit.";
  return "The pitch was a strike.";
};

const stealResult = ({ call, over }: Play): string => {
  const { steal, pickoff, away } = over;
  if (steal)
    return steal.safe
      ? "It worked: the runner is safe."
      : "It didn't work: the runner was caught and is out.";
  if (pickoff)
    return pickoff.result === "out"
      ? "It didn't work: the pitcher picked the runner off."
      : "The runner moved up on the pitcher's throw instead.";
  if (call === "inPlay") return "The batter hit the ball, so it didn't count as a steal.";
  if (call === "foul") return "The ball went foul, so the runner went back.";
  if (away) return "The pitch got away, so it didn't count as a steal.";
  return "It didn't count as a steal.";
};

export const resultOf = ({ kind, answer }: ManagerCall, play: Play): string => {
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
  return `${told} ${pitchResult(play)}`;
};
