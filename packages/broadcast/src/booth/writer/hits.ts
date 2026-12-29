import type { PitchEvent, RunnerMove } from "@feat/gameplay/context/playEvents";

import { fellBetween, firstToThird, outOnHit, throwToThird, whereOut } from "../../timeline/onHits";
import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { pbp, PRIORITY } from "./context";
import { spokenPlayer } from "./names";
import { FELL_BETWEEN, FIRST_TO_THIRD, HIT_REACTION, OUT_ON_HIT } from "./phrases/hits";
import type { Tokens } from "./tokens";
import { flag } from "./tokens";
import type { BoothView } from "./view";

const BAGS = ["first", "second", "third", "home"] as const;

/** Is there something to say about the runners on this hit, besides who scored? */
export const hasNewsOnHit = (event: PitchEvent): boolean =>
  // Where a runner got to means nothing once the game is over. An out may be what ended it.
  Boolean(outOnHit(event) || (!event.endsGame && firstToThird(event)));

const outBank = (event: PitchEvent, out: RunnerMove): readonly string[] => {
  const at = whereOut(event, out);
  if (at === "between") return OUT_ON_HIT.between;
  const bag = at === null ? "first" : BAGS[at];
  // Nobody stretches a hit into first, so this was somebody who went back.
  if (bag === "first") return OUT_ON_HIT.anywhere;
  return OUT_ON_HIT[out.from === "batter" ? "stretching" : "runner"][bag];
};

/** The out on the bases, or the runner who took two of them on a single. */
export const newsOnHit = (
  { deck }: Booth,
  view: BoothView,
  event: PitchEvent,
  tokens: Tokens,
  maxSeconds: number,
): BoothLine[] => {
  if (!hasNewsOnHit(event)) return [];
  const out = outOnHit(event);
  if (out) {
    // An out has to be told, even when it runs a little late.
    const text = deck.draw(outBank(event, out), tokens, { maxSeconds });
    return pbp(text, "excited", PRIORITY.call);
  }
  const id = firstToThird(event)!.playerId;
  const runner = id ? spokenPlayer(view.state, view.batting, id) : null;
  const { any, throw: thrown } = FIRST_TO_THIRD;
  const text = deck.draw(
    // Nobody hears of a throw that had no chance to be seen.
    throwToThird(event) ? thrown : any,
    { ...tokens, runner: runner?.named ? runner.short : undefined },
    { maxSeconds, strict: true },
  );
  return pbp(text, "excited", PRIORITY.run);
};

/** The hit that dropped between two fielders, or null when it was any other. */
export const fallsIn = ({ deck }: Booth, event: PitchEvent, maxSeconds: number): string | null => {
  if (event.endsGame || !fellBetween(event)) return null;
  const bank = event.result === "single" ? FELL_BETWEEN.single : FELL_BETWEEN.more;
  return deck.draw(bank, {}, { maxSeconds, strict: true });
};

/** What Jim makes of it, the oddest first, and what has to be true for some of it. */
export const hitReaction = (
  event: PitchEvent,
): { bank: readonly string[]; tokens: Tokens } | null => {
  const tokens = { ifFlyScores: flag(!event.endsHalf && event.after.outs < 2) };
  if (fellBetween(event)) return { bank: HIT_REACTION.fellBetween, tokens };
  if (outOnHit(event)) return { bank: HIT_REACTION.thrownOut, tokens };
  return firstToThird(event) ? { bank: HIT_REACTION.firstToThird, tokens } : null;
};
