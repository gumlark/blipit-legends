import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import type { HandPitch } from "../testing/handPlays.testHelper";
import { handPitch, handState, withRunners } from "../testing/handPlays.testHelper";

type Moment = Pick<State, "inning" | "atBat" | "score"> &
  Pick<HandPitch, "result" | "outcome" | "runs" | "outs"> & {
    /** Outs before the play. */
    already?: number;
    /** Runners on first, second and third. */
    on?: readonly [first: boolean, second: boolean, third: boolean];
  };

const NOBODY = [false, false, false] as const;
export const FIRST = [true, false, false] as const;
export const SECOND = [false, true, false] as const;
export const THIRD = [false, false, true] as const;

/** A game as its moments that matter, numbered from 1. What came between them is left out. */
export const story = (...moments: Moment[]): PitchEvent[] =>
  moments.map(({ inning, atBat, score, already = 0, on = NOBODY, ...play }, i) => ({
    ...handPitch({
      ...play,
      before: withRunners(handState({ inning, atBat, score, outs: already }), on),
    }),
    seq: i + 1,
  }));

/** The home side is ahead 1-2 after a homer late in the game, and holds on. */
export const game = story(
  { inning: 2, atBat: 0, score: [0, 0], result: "single", on: THIRD },
  { inning: 3, atBat: 1, score: [1, 0], result: "single", on: THIRD },
  { inning: 7, atBat: 1, score: [1, 1], result: "homerun" },
  { inning: 8, atBat: 0, score: [1, 2], result: "single" },
  { inning: 8, atBat: 0, score: [1, 2], outcome: "called_strike" },
  { inning: 9, atBat: 0, score: [1, 2], result: "strikeout", already: 2 },
);
