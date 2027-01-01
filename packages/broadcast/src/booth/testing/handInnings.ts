import type { PlayEvent, State } from "@feat/gameplay/context/index";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import { handChange, handPickoff, handPlays, handSteal } from "../../testing/handPlays.testHelper";

type Play = HandPitch | ((now: State) => PlayEvent);

const ball: Play = { outcome: "ball" };
const strike: Play = { outcome: "called_strike" };
const foul: Play = { outcome: "foul" };
const miss: Play = { outcome: "swinging_strike" };
const caughtStealing: Play = (now) => handSteal(now, { success: false });

/** Six half innings with something of everything. The visitors get the first, the third and so on. */
const HALVES: Play[][] = [
  [
    ...[strike, ball, foul, { result: "strikeout" } as const],
    ...[ball, { result: "single" } as const, (now: State) => handSteal(now)],
    ...[ball, { result: "ground_out" } as const, strike, foul, { result: "fly_out" } as const],
  ],
  [
    ...[ball, strike, ball, ball, { result: "walk" } as const],
    ...[(now: State) => handPickoff(now), miss, { result: "double_play" } as const],
    ...[ball, { result: "homerun" } as const, foul, ball, { result: "pop_out" } as const],
  ],
  [
    ...[ball, strike, { result: "double" } as const, { result: "sacrifice_bunt" } as const],
    ...[strike, { result: "sacrifice_fly" } as const],
    ...[miss, foul, foul, ball, { result: "strikeout" } as const],
  ],
  [
    ...[
      foul,
      { result: "reached_on_error" } as const,
      ball,
      { result: "fielders_choice" } as const,
    ],
    ...[strike, { result: "line_out" } as const, ball, ball, { result: "ground_out" } as const],
  ],
  [
    ...[ball, { result: "triple" } as const, strike, { result: "single" } as const],
    ...[ball, caughtStealing, (now: State) => handChange(now, "pitching_change")],
    ...[strike, { result: "fly_out" } as const, foul, ball, miss, { result: "strikeout" } as const],
  ],
  [
    (now) => handChange(now, "pinch_hitter"),
    ...[strike, ball, { result: "double" } as const, foul, { result: "ground_out" } as const],
    ...[{ outcome: "intentional_walk", result: "walk" } as const, ball],
    { result: "double_play" },
  ],
];

/**
 * Plays written by hand from the state given until the game is over: nine innings, which the
 * visitors win. With `halves`, only that many half innings.
 */
export const handInnings = (first: State, halves = 18): PlayEvent[] => {
  const plays = Array.from({ length: halves }, (_, i) => HALVES[i % HALVES.length]).flat();
  return handPlays(first, ...plays);
};
