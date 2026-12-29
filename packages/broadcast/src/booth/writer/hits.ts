import type { PitchEvent, RunnerMove } from "@feat/gameplay/context/playEvents";

import { fellBetween, firstToThird, outOnHit, throwToThird } from "../../timeline/onHits";
import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { pbp, PRIORITY } from "./context";
import { spokenPlayer } from "./names";
import { FELL_BETWEEN, FIRST_TO_THIRD, HIT_REACTION, OUT_ON_HIT } from "./phrases/hits";
import type { Tokens } from "./tokens";
import type { BoothView } from "./view";

type Bag = "second" | "third" | "home";
const NEXT: Partial<Record<NonNullable<PitchEvent["result"]>, Bag>> = {
  single: "second",
  double: "third",
  triple: "home",
};
const BAGS: Record<number, Bag> = { 1: "second", 2: "third", 3: "home" };
/** The engine numbers the bags from one, and the plate is the fourth. */
const THROWN_TO: Record<number, Bag> = { 2: "second", 3: "third", 4: "home" };

/** Is there something to say about the runners on this hit, besides who scored? */
export const hasNewsOnHit = (event: PitchEvent): boolean =>
  !event.endsGame && Boolean(outOnHit(event) || firstToThird(event));

/** Where he was thrown out, or null when only the tag is known. */
const goingFor = (event: PitchEvent, { from, outAt }: RunnerMove): Bag | null => {
  if (outAt !== undefined) return BAGS[outAt] ?? null;
  const next = from === "batter" ? NEXT[event.result!] : undefined;
  const thrown = event.recorded?.steps.some(
    (step) => step.type === "threw" && typeof step.to === "number" && THROWN_TO[step.to] === next,
  );
  return next && thrown ? next : null;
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
    const bag = goingFor(event, out);
    const bank = bag && OUT_ON_HIT[out.from === "batter" ? "stretching" : "runner"][bag];
    // An out has to be told, even when it runs a little late.
    const text = bank
      ? deck.draw(bank, tokens, { maxSeconds })
      : deck.draw(OUT_ON_HIT.anywhere, tokens, { maxSeconds });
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

/** What Jim makes of it, the oddest first. */
export const hitReaction = (event: PitchEvent): readonly string[] | null => {
  if (fellBetween(event)) return HIT_REACTION.fellBetween;
  if (outOnHit(event)) return HIT_REACTION.thrownOut;
  return firstToThird(event) ? HIT_REACTION.firstToThird : null;
};
