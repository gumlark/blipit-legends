import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";

import { handPitch } from "../booth/testing/hand.testHelper";
import { makeNamedMatchup } from "../booth/testing/transcript";

const initial = makeNamedMatchup(4);

export interface Told {
  /** Where the play comes in the game. */
  seq: number;
  result: PitchEvent["result"];
  inning?: number;
  team?: 0 | 1;
  /** The score before the play, visitors first. */
  was?: [number, number];
  runs?: number;
  outs?: number;
  endsGame?: boolean;
}

/** One turn at bat of a game, written by hand: who was ahead, and what the play changed. */
export const play = (told: Told): PitchEvent => {
  const { seq, result, inning = 1, team = 0, was = [0, 0], runs = 0, endsGame = false } = told;
  const out = ["strikeout", "ground_out", "fly_out", "fielders_choice"].includes(result ?? "");
  const outs = told.outs ?? (out ? 1 : 0);
  const score: [number, number] = [...was];
  score[team] += runs;
  const before = { ...initial, inning, atBat: team, score: was };
  return handPitch(before, {
    seq,
    after: { ...before, score, gameOver: endsGame },
    outcome: "in_play",
    swung: true,
    contact: "line_drive",
    result,
    runs,
    outs,
    endsHalf: endsGame,
    endsGame,
  });
};

/** A game the home side wins 4 to 3, with a bit of everything in it. */
export const game = (): PlayEvent[] => [
  play({ seq: 1, result: "strikeout" }),
  play({ seq: 2, result: "walk" }),
  play({ seq: 3, result: "homerun", inning: 2, runs: 2 }),
  play({ seq: 4, result: "strikeout", inning: 2, team: 1, was: [2, 0] }),
  play({ seq: 5, result: "double", inning: 3, team: 1, was: [2, 0], runs: 1 }),
  play({ seq: 6, result: "reached_on_error", inning: 3, team: 1, was: [2, 1] }),
  play({ seq: 7, result: "strikeout", inning: 4, was: [2, 1] }),
  play({ seq: 8, result: "single", inning: 5, team: 1, was: [2, 1], runs: 1 }),
  play({ seq: 9, result: "triple", inning: 6, was: [2, 2] }),
  play({ seq: 10, result: "single", inning: 6, was: [2, 2], runs: 1 }),
  play({ seq: 11, result: "strikeout", inning: 7, was: [3, 2] }),
  play({ seq: 12, result: "double_play", inning: 8, team: 1, was: [3, 2], outs: 2 }),
  play({ seq: 13, result: "ground_out", inning: 8, team: 1, was: [3, 2] }),
  play({ seq: 14, result: "homerun", inning: 9, team: 1, was: [3, 2], runs: 2, endsGame: true }),
];

/** The same game, had the visitors held on: it ends with an out. */
export const gameEndingOnAnOut = (): PlayEvent[] => [
  ...game().slice(0, -1),
  play({ seq: 14, result: "fly_out", inning: 9, team: 1, was: [3, 2], endsGame: true }),
];

/** A late, close game full of strikeouts, walks and errors, won by one home run. */
export const pitchersDuel = (): PlayEvent[] => [
  ...[1, 2, 3, 4, 5].map((seq) => play({ seq, result: "strikeout", inning: 8 })),
  play({ seq: 6, result: "walk", inning: 8 }),
  play({ seq: 7, result: "reached_on_error", inning: 8 }),
  play({ seq: 8, result: "ground_out", inning: 8 }),
  play({ seq: 9, result: "double", inning: 9 }),
  play({ seq: 10, result: "triple", inning: 9 }),
  play({ seq: 11, result: "homerun", inning: 9, team: 1, runs: 1, endsGame: true }),
];
