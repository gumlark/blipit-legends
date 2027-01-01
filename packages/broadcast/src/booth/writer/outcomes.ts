import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import { isThrownOutTagging } from "../../timeline/tagUps";
import type { Energy } from "../types";
import { outOnFly } from "./advances";
import { buntCall } from "./countCalls";
import type { Deck } from "./deck";
import * as PITCH from "./phrases/pitches";
import * as RES from "./phrases/results";
import { buntAttempt, swings } from "./playFacts";
import { askedOut } from "./swingCheck";
import type { Tokens } from "./tokens";

const outcomeBank = (event: PitchEvent, tokens: Tokens): readonly string[] => {
  const { result, outcome, endsGame, runs, recorded } = event;
  const walkOff = endsGame && event.battingTeam === 1 && runs > 0;
  if (walkOff) return result === "homerun" ? RES.WALK_OFF_HOMER : RES.WALK_OFF;
  if (tokens.ifCarried !== undefined) return RES.CARRIED;
  if (result === "walk") {
    if (outcome === "intentional_walk") return PITCH.INTENTIONAL_WALK;
    if (recorded?.call === "hitBatter")
      return runs > 0 ? PITCH.HIT_BATTER_FORCES_RUN : PITCH.HIT_BATTER;
    return runs > 0 ? PITCH.WALK_FORCES_RUN : PITCH.WALK;
  }
  if (result === "strikeout") {
    if (outcome === "called_strike") return PITCH.STRIKEOUT_LOOKING;
    if (recorded?.tip) return PITCH.STRIKEOUT_TIPPED;
    if (recorded?.check) return PITCH.STRIKEOUT_WENT;
    return event.swung ? PITCH.STRIKEOUT_SWINGING : PITCH.STRIKEOUT_BUNT;
  }
  if (result === "homerun" && runs === 4) return RES.GRAND_SLAM;
  return RES.RESULT[result!];
};

export const drawOutcome = (
  deck: Deck,
  event: PitchEvent,
  tokens: Tokens,
  maxSeconds: number,
): string | null => {
  if (event.result === "strikeout" && buntAttempt(event) && !(event.endsGame && event.runs > 0))
    return buntCall(deck, event, maxSeconds);
  const bank = outcomeBank(event, tokens);
  if (bank === RES.CARRIED) {
    const named = tokens.carrier ? deck.draw(bank, tokens, { maxSeconds, strict: true }) : null;
    return (
      named ??
      deck.draw([RES.OUT_AT_FIRST], tokens, { maxSeconds }) ??
      deck.draw(RES.CARRIED_ALTERNATIVES, tokens, { maxSeconds })
    );
  }
  const caughtOff = outOnFly(event);
  return (
    askedOut(deck, event, maxSeconds) ??
    (caughtOff && deck.draw(caughtOff, tokens, { maxSeconds })) ??
    deck.draw(bank, tokens, {
      maxSeconds,
      preferBatter:
        event.result === "double" || event.result === "triple" || event.result === "homerun",
    })
  );
};

export const callEnergy = (event: PitchEvent): Energy => {
  const { result, runs, endsGame, before, after } = event;
  const swing = swings(event);
  if (result === "homerun" || (endsGame && runs > 0)) return "electric";
  if (result === "triple" || (swing && before.inning >= 7)) return "electric";
  if (result === "double_play" || result === "double" || runs > 0) return "excited";
  if (isThrownOutTagging(event)) return "excited";
  if (result === "strikeout") return after.outs === 0 || before.inning >= 7 ? "excited" : "engaged";
  if (result === "single" || result === "line_out") return "engaged";
  return "calm";
};
