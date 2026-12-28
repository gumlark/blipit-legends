import type { PlayEvent, PlayEventBase, RunnerMove } from "@feat/gameplay/context/playEvents";

import type { BoothLine, BoothRequest, Energy } from "../types";
import type { Booth } from "./context";
import { asItHappens, color, pbp, PRIORITY, reply } from "./context";
import { BEHIND_THE_RUN, MOVED_OVER } from "./phrases/advances";
import { PICKOFF, PICKOFF_COLOR, THROW_OVER } from "./phrases/pickoffs";
import { LAST_OUT } from "./phrases/results";
import { secondsFor } from "./words";

type Microphone = Pick<Booth, "deck" | "available">;

/** An older pack can keep calling the game. Synthesize only a missing play call. */
const requiredCall = (
  deck: Booth["deck"],
  bank: readonly [string, ...string[]],
  energy: Energy,
  backup?: string,
): BoothLine[] => {
  const text = deck.draw(bank, {}) ?? (backup && deck.draw([backup], {}));
  if (text) return pbp(text, energy, PRIORITY.call);
  return [
    { speaker: "play_by_play", text: bank[0], energy, priority: PRIORITY.call, unrecorded: true },
  ];
};

/** The target is public at release, even when nobody knows whether the runner will get back. */
export const throwOver = ({ deck }: Microphone, base: keyof typeof THROW_OVER): BoothLine[] =>
  asItHappens(requiredCall(deck, [THROW_OVER[base]], "excited"));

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

/** The booth only needs the target, ruling and snapshots from a throw between pitches. */
export interface PickoffPlay extends PlayEventBase, PickoffRuling {
  kind: "pickoff";
  pickoff: PickoffRuling["pickoff"] & { base: keyof typeof THROW_OVER };
}

export const pickoffCall = (
  booth: Microphone,
  beat: BoothRequest["beat"],
  event: PlayEvent | PickoffPlay,
): BoothLine[] | null => {
  if (event.kind !== "pickoff") return null;
  if (beat === "windup") return [];
  if (beat === "contact") return throwOver(booth, event.pickoff.base);
  if (beat !== "result") return null;
  const error = event.after.errorLog.length > event.before.errorLog.length;
  return pickoffResult(booth, { ...event, error });
};

/** Read actual destinations. A failed throw by itself promises neither a base nor an error. */
const advancement = ({ moves }: Ruling): keyof typeof MOVED_OVER | null => {
  const advanced = moves.filter(
    ({ from, to }) => typeof from === "number" && typeof to === "number" && to > from,
  );
  if (advanced.length > 1) return "both";
  if (advanced[0]?.to === 2) return "third";
  if (advanced[0]?.to === 1) return "second";
  return null;
};

const QUICK_MOVE = {
  both: "Both move up!",
  second: "He gets second!",
  third: "He gets third!",
} as const;

/** Leave a beat between Walt's sentences, including the two parts of a ruling. */
const fits = (booth: Microphone, lines: BoothLine[]) =>
  secondsFor(lines) + (lines.length - 1) * 0.14 <= booth.available;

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
): BoothLine[] => requiredCall(deck, PICKOFF[ruling], "engaged");

export const pickoffResult = (booth: Microphone, event: PickoffRuling): BoothLine[] => {
  const { deck } = booth;
  const { result, miss, dive, attempt } = event.pickoff;
  if (result === "return") {
    const back = requiredCall(deck, PICKOFF.back, "engaged", "Safe!");
    if (miss) {
      // A bobble can end with everybody back where they started. No award, no error.
      const loose = requiredCall(deck, PICKOFF[miss], "excited");
      const both = [...loose, ...back];
      return fits(booth, both) ? both : back;
    }
    return explain(
      booth,
      back,
      attempt === 2 ? PICKOFF_COLOR.second : dive ? PICKOFF_COLOR.dive : undefined,
    );
  }
  if (result === "out") {
    const out = requiredCall(deck, PICKOFF.out, "electric", "Out at the bag!");
    if (event.endsGame || event.endsHalf) {
      const close = event.endsGame ? ["And that's the ball game!"] : LAST_OUT.retired;
      return [...out, ...pbp(deck.draw(close, {}), "engaged", PRIORITY.score)];
    }
    return explain(booth, out, PICKOFF_COLOR.tag);
  }
  const balk = result === "excessDisengagement";
  const call = balk
    ? penalty(booth, result)
    : requiredCall(deck, PICKOFF[miss ?? "loose"], "excited");
  const advance = advancement(event);
  if (!advance && !event.runs) return call;
  const lines = [...call];
  if (event.runs) {
    const text = event.endsGame
      ? "The winning run is home!"
      : event.runs === 1
        ? "A run scores!"
        : "Two runs are in!";
    const score = requiredCall(deck, [text], "excited");
    if (!fits(booth, [...lines, ...score])) {
      // An award can bring the man on third home even on the fastest clock.
      if (balk && !event.endsGame && event.runs === 1)
        return requiredCall(deck, ["Balk, a run scores!"], "excited");
      return score;
    }
    lines.push(...score);
    if (event.endsGame) return lines;
  }
  if (advance) {
    const bank = event.runs ? BEHIND_THE_RUN : MOVED_OVER;
    const movement = requiredCall(deck, [bank[advance][0]], "excited");
    if (!fits(booth, [...lines, ...movement])) {
      // Never leave a listener at "the throw gets away" without the runner's destination.
      if (event.runs) return lines;
      const quick = QUICK_MOVE[advance];
      if (balk) return requiredCall(deck, [`Balk, ${quick.toLowerCase()}`], "excited");
      if (fits(booth, movement)) return movement;
      return requiredCall(deck, [quick], "excited");
    }
    lines.push(...movement);
  }
  if (event.error && result === "advance" && !event.endsGame) {
    const error = pbp(deck.draw(["That's an error."], {}), "engaged", PRIORITY.setup);
    if (fits(booth, [...lines, ...error])) lines.push(...error);
  }
  const reset = attempt >= 2 && !event.endsGame && !event.endsHalf;
  return explain(booth, lines, reset ? PICKOFF_COLOR.reset : undefined);
};
