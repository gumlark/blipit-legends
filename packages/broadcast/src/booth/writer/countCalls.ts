import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { pbp } from "./context";
import { PRIORITY } from "./context";
import type { Deck } from "./deck";
import * as PITCH from "./phrases/pitches";
import type { Whereabouts } from "./pitchSpot";
import { buntAttempt } from "./playFacts";
import { askedCount } from "./swingCheck";
import type { Tokens } from "./tokens";
import { countWords } from "./tokens";
import { flag } from "./tokens";
import { spell } from "./words";

/** Walt has both halves of these calls in the starter pack. On a short clock keep the ruling. */
export const buntCall = (deck: Deck, event: PitchEvent, maxSeconds: number): string | null => {
  const { after, outcome, result } = event;
  const lead = outcome === "foul" ? "Foul ball." : "Missed it.";
  const last = result === "strikeout";
  const ending = last ? "Strike three!" : `${countWords(after.balls, after.strikes)}.`;
  return (
    deck.draw([`${lead} ${ending}`], {}, { maxSeconds, strict: true }) ??
    deck.draw([last ? ending : lead], {})
  );
};

/** A swing he couldn't hold back and a tip the catcher held are strikes, but no clean misses. */
const strikeBank = ({ recorded }: PitchEvent): string[] | null => {
  if (recorded?.tip) return PITCH.TIPPED;
  return recorded?.check ? PITCH.WENT : null;
};

export const countCall = (
  booth: Booth,
  event: PitchEvent,
  tokens: Tokens,
  where: Whereabouts,
): BoothLine[] => {
  const { deck, style } = booth;
  const { before, after, outcome } = event;
  const radio = style === "radio";
  const full = after.balls === 3 && after.strikes === 2;
  const tense = after.balls === 3 || after.strikes === 2;
  if (buntAttempt(event))
    return pbp(buntCall(deck, event, booth.available), full ? "engaged" : "calm", PRIORITY.call);
  const asked = askedCount(booth, event, tense ? "engaged" : "calm");
  if (asked.length) return asked;
  const quiet = !radio && !tense && deck.roll("quiet") < (outcome === "ball" ? 0.45 : 0.25);
  if (quiet) return [];
  const [plain, extra] =
    outcome === "ball"
      ? [PITCH.BALL, PITCH.BALL_RADIO]
      : outcome === "foul"
        ? [PITCH.FOUL, PITCH.FOUL_RADIO]
        : outcome === "called_strike"
          ? [PITCH.CALLED, PITCH.CALLED_RADIO]
          : [strikeBank(event) ?? PITCH.WHIFF, strikeBank(event) ? [] : PITCH.WHIFF_RADIO];
  const same = before.balls === after.balls && before.strikes === after.strikes;
  const bank = full && !same ? PITCH.FULL_COUNT : radio ? [...plain, ...extra] : plain;
  const text = deck.draw(
    bank.filter(where.allows),
    {
      ...tokens,
      count: countWords(after.balls, after.strikes),
      ballNumber: spell(after.balls),
      strikeNumber: spell(after.strikes),
      ifSame: flag(same),
    },
    { maxSeconds: booth.available },
  );
  return pbp(text, full ? "engaged" : "calm", PRIORITY.call);
};
