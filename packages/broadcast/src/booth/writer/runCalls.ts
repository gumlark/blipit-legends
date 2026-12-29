import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { StealEvent } from "@feat/gameplay/context/playEvents";

import type { BoothLine } from "../types";
import { scoresOnFly } from "./advances";
import type { Booth } from "./context";
import { pbp } from "./context";
import { PRIORITY } from "./context";
import * as RES from "./phrases/results";
import { swings } from "./playFacts";
import { seriesWon } from "./series";
import { winsSeries } from "./series";
import type { Tokens } from "./tokens";

/** Says who scored if that is known and there is time for the names. */
const whoScored = (
  { deck }: Booth,
  bank: readonly string[],
  tokens: Tokens,
  maxSeconds: number,
): string | null =>
  deck.draw(
    bank.filter((t) => t.includes("{scorer")),
    tokens,
    { maxSeconds, strict: true },
  ) ?? deck.draw(bank, tokens, { maxSeconds });

/** Ways to say what the runs did to the score. */
export const scoreBank = ({ before, after, battingTeam: team }: PitchEvent): readonly string[] => {
  const other = (1 - team) as 0 | 1;
  const wasBy = before.score[team] - before.score[other];
  const isBy = after.score[team] - after.score[other];
  if (isBy === 0) return RES.SWING_OF_SCORE.tied;
  if (wasBy > 0 || isBy < 0) return RES.SWING_OF_SCORE.plain;
  const first = before.score[0] + before.score[1] === 0 && before.inning <= 5;
  return first
    ? [...RES.SWING_OF_SCORE.first, ...RES.SWING_OF_SCORE.ahead]
    : RES.SWING_OF_SCORE.ahead;
};

/** The call of a sacrifice fly has the run in it, unless the catch was called by itself. */
const tellsTheRun = ({ caught }: Booth, { result, seq }: PitchEvent): boolean =>
  result === "sacrifice_fly" && caught !== seq;

export const scoringLines = (
  booth: Booth,
  event: PitchEvent,
  tokens: Tokens,
  seconds: number,
): BoothLine[] => {
  const { deck } = booth;
  const { runs } = event;
  const homer = event.result === "homerun";
  const lines: BoothLine[] = [];
  if (homer && runs < 4) {
    lines.push(
      ...pbp(deck.draw(RES.HOMER_SIZE[runs === 1 ? "one" : "many"], tokens), "excited", 7),
    );
  } else if (!homer && event.result !== "walk" && !tellsTheRun(booth, event)) {
    const arrives = runs === 1 ? scoresOnFly(booth, event, seconds) : null;
    lines.push(
      ...pbp(
        arrives ?? whoScored(booth, RES.SCORING[runs === 1 ? "one" : "many"], tokens, seconds),
        "excited",
        PRIORITY.run,
      ),
    );
  }
  const bank = scoreBank(event);
  const swing = swings(event);
  lines.push(...pbp(deck.draw(bank, tokens), swing ? "excited" : "engaged", PRIORITY.score));
  return lines;
};

export const finalCall = (
  booth: Booth,
  event: PitchEvent | StealEvent,
  tokens: Tokens,
  room: number,
): BoothLine[] => {
  const winner = event.after.score[0] > event.after.score[1] ? "away" : "home";
  const t: Tokens = { ...tokens };
  for (const [key, value] of Object.entries(tokens)) {
    if (key === winner || key.startsWith(`${winner}:`)) t[key.replace(winner, "winner")] = value;
  }
  if (winsSeries(booth, event.after)) return seriesWon(booth, event.after, room);
  return pbp(booth.deck.draw(RES.FINAL_OUT, t), "electric", PRIORITY.score);
};
