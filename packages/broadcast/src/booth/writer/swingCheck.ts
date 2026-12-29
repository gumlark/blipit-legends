import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import type { BoothLine, Energy } from "../types";
import type { Booth } from "./context";
import { color, pbp, PRIORITY, reply } from "./context";
import type { Deck } from "./deck";
import * as CHECK from "./phrases/checkedSwings";
import { once } from "./react";
import type { Tokens } from "./tokens";
import { countWords, flag } from "./tokens";
import { estimateSeconds, secondsFor } from "./words";

/** Share of the answers that Jim explains, until he has said it all once. */
const EXPLAINS = 0.4;

/** Whom the plate umpire asked, as long as the answer decided the pitch. */
const askedOf = ({ recorded, outcome }: PitchEvent): "first" | "third" | null => {
  const check = recorded?.check;
  if (!check || check.by === "plate") return null;
  return outcome === (check.went ? "swinging_strike" : "ball") ? check.by : null;
};

const whom = (post: "first" | "third"): Tokens => ({
  ifFirst: flag(post === "first"),
  ifThird: flag(post === "third"),
});

const rulingBank = ({ result, recorded }: PitchEvent): readonly string[] => {
  const went = recorded?.check?.went;
  if (result) return went ? CHECK.YES_STRIKE_THREE : CHECK.NO_BALL_FOUR;
  return went ? CHECK.YES : CHECK.NO;
};

const needsCount = (booth: Booth, { after }: PitchEvent): boolean =>
  booth.style === "radio" || after.balls === 3 || after.strikes === 2;

const askedFirst = (deck: Deck, post: "first" | "third", maxSeconds: number): string | null =>
  deck.draw(CHECK.ASKS, whom(post), { maxSeconds, strict: true });

/** Strike three or ball four, as first or third base ruled it. */
export const askedOut = (deck: Deck, event: PitchEvent, maxSeconds: number): string | null => {
  const post = askedOf(event);
  // A walk that brings in a run is about the run.
  if (!post || event.runs > 0) return null;
  const answer = deck.draw(rulingBank(event), whom(post), { maxSeconds });
  if (!answer) return null;
  // Whatever else happened needs the time more than the question does.
  const more =
    event.endsHalf ||
    event.endsGame ||
    event.moves.some((m) => m.to === "out" && m.from !== "batter");
  const asks = more ? null : askedFirst(deck, post, maxSeconds - estimateSeconds(answer));
  return asks ? `${asks} ${answer}` : answer;
};

/** The answer, the count where people need it, and the question if there is time for that too. */
const askedPitch = (booth: Booth, event: PitchEvent, post: "first" | "third"): string | null => {
  const { deck, available } = booth;
  const answer = deck.draw(rulingBank(event), whom(post), { maxSeconds: available });
  if (!answer) return null;
  let left = available - estimateSeconds(answer);
  const { balls, strikes } = event.after;
  const count = `${countWords(balls, strikes)}.`;
  const sayCount = () => {
    const text = deck.draw([count], {}, { maxSeconds: left, strict: true });
    left -= text ? estimateSeconds(text) : 0;
    return text;
  };
  const needed = needsCount(booth, event) ? sayCount() : null;
  // At Fast there may be time for one thing only, and then the full count is the news.
  if (!needed && balls === 3 && strikes === 2) return null;
  const asks = askedFirst(deck, post, left);
  left -= asks ? estimateSeconds(asks) : 0;
  return [asks, answer, needed ?? sayCount()].filter(Boolean).join(" ");
};

/**
 * Jim on why anybody asks, after no more than the answer: there is seldom time for it all.
 * Only where the count is on the screen and isn't the story.
 */
const explained = (booth: Booth, event: PitchEvent, energy: Energy): BoothLine[] => {
  const { deck, available } = booth;
  const post = askedOf(event);
  if (!post || needsCount(booth, event) || deck.roll("why-ask") > EXPLAINS) return [];
  const answer = deck.draw(rulingBank(event), whom(post), { maxSeconds: available });
  const call = pbp(answer, energy, PRIORITY.call);
  const why = deck.draw(CHECK.WHY_ASK, whom(post), {
    maxSeconds: available - secondsFor(call) - 0.2,
    strict: true,
    by: "color",
  });
  const jim = color(once(booth, why), "engaged", PRIORITY.insight);
  return call.length && jim.length ? [...call, ...reply(jim)] : [];
};

/** The call of a pitch that goes on with the at-bat, when first or third base had to rule. */
export const askedCount = (booth: Booth, event: PitchEvent, energy: Energy): BoothLine[] => {
  const post = askedOf(event);
  if (!post) return [];
  const both = explained(booth, event, energy);
  return both.length ? both : pbp(askedPitch(booth, event, post), energy, PRIORITY.call);
};

/** What Jim says about a strikeout that was ruled at first or third, or null if it wasn't. */
export const afarBank = (event: PitchEvent): readonly string[] | null =>
  event.result === "strikeout" && askedOf(event) ? CHECK.STRUCK_OUT_FROM_AFAR : null;
