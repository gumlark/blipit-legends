import type { RunnerMove } from "@feat/gameplay/context/playEvents";

import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { asItHappens, color, pbp, PRIORITY, reply } from "./context";
import { MOVED_OVER } from "./phrases/advances";
import { PICKOFF, PICKOFF_COLOR, THROW_OVER } from "./phrases/pickoffs";
import { LAST_OUT } from "./phrases/results";
import { secondsFor } from "./words";

type Microphone = Pick<Booth, "deck" | "available">;

/** The target is public at release, even when nobody knows whether the runner will get back. */
export const throwOver = ({ deck }: Microphone, base: keyof typeof THROW_OVER): BoothLine[] =>
  asItHappens(pbp(deck.draw([THROW_OVER[base]], {}), "excited", PRIORITY.call));

interface Ruling {
  moves: readonly RunnerMove[];
  runs: number;
  /** Only set after a scorer has charged a fielding error. */
  error?: boolean;
  endsHalf: boolean;
  endsGame: boolean;
}

interface PickoffRuling extends Ruling {
  pickoff: {
    attempt: number;
    dive: boolean;
    miss: "throw" | "drop" | null;
    result: "return" | "out" | "advance" | "excessDisengagement";
  };
}

/** Read actual destinations. A failed throw by itself promises neither a base nor an error. */
const advancement = ({ moves, runs, endsGame }: Ruling): string | null => {
  if (runs) {
    if (endsGame) return "The winning run is home!";
    return runs === 1 ? "A run scores!" : "Two runs are in!";
  }
  const advanced = moves.filter(
    ({ from, to }) => typeof from === "number" && typeof to === "number" && to > from,
  );
  if (advanced.length > 1) return MOVED_OVER.both[0];
  if (advanced[0]?.to === 2) return MOVED_OVER.third[0];
  if (advanced[0]?.to === 1) return MOVED_OVER.second[0];
  return null;
};

const explain = (booth: Microphone, lines: BoothLine[], text?: string): BoothLine[] => {
  if (!text || !lines.length || !booth.deck.offers([text], "color")) return lines;
  const exchange = [...lines, ...reply(color(text, "engaged", PRIORITY.insight))];
  const breaths = (lines.length - 1) * 0.14 + 0.26;
  return secondsFor(exchange) + breaths <= booth.available ? exchange : lines;
};

/** Never infer a clock violation or a balk from a delay, a pitch count or a failed pickoff. */
export const penalty = (
  { deck }: Microphone,
  ruling: "balk" | "automaticBall" | "automaticStrike" | "excessDisengagement",
): BoothLine[] => pbp(deck.draw(PICKOFF[ruling], {}), "engaged", PRIORITY.call);

export const pickoffResult = (booth: Microphone, event: PickoffRuling): BoothLine[] => {
  const { deck } = booth;
  const { result, miss, dive, attempt } = event.pickoff;
  if (result === "return") {
    const back = pbp(deck.draw(PICKOFF.back, {}), "engaged", PRIORITY.call);
    if (miss) {
      // A bobble can end with everybody back where they started. No award, no error.
      const loose = pbp(deck.draw(PICKOFF[miss], {}), "excited", PRIORITY.call);
      const both = [...loose, ...back];
      return !back.length || secondsFor(both) + 0.14 <= booth.available ? both : back;
    }
    return explain(
      booth,
      back,
      attempt === 2 ? PICKOFF_COLOR.second : dive ? PICKOFF_COLOR.dive : undefined,
    );
  }
  if (result === "out") {
    const out = pbp(
      deck.draw(PICKOFF.out, {}) ?? deck.draw(["Out at the bag!"], {}),
      "electric",
      PRIORITY.call,
    );
    if (event.endsGame || event.endsHalf) {
      const close = event.endsGame ? ["And that's the ball game!"] : LAST_OUT.retired;
      return [...out, ...pbp(deck.draw(close, {}), "engaged", PRIORITY.score)];
    }
    return explain(booth, out, PICKOFF_COLOR.tag);
  }
  const call =
    result === "excessDisengagement"
      ? penalty(booth, result)
      : pbp(deck.draw(PICKOFF[miss ?? "loose"], {}), "excited", PRIORITY.call);
  const advance = advancement(event);
  if (!advance || !deck.offers([advance], "play_by_play")) return call;
  const lines = [...call, ...pbp(advance, "excited", PRIORITY.run)];
  if (event.error && result === "advance" && !event.endsGame) {
    const error = pbp(deck.draw(["That's an error."], {}), "engaged", PRIORITY.setup);
    if (secondsFor([...lines, ...error]) + lines.length * 0.14 <= booth.available)
      lines.push(...error);
  }
  const reset = attempt >= 2 && !event.endsGame && !event.endsHalf;
  return explain(booth, lines, reset ? PICKOFF_COLOR.reset : undefined);
};
