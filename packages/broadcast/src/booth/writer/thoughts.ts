import type { State } from "@feat/gameplay/context/index";
import { clinches } from "@feat/gameplay/context/seriesPlace";

import { finalInning } from "../../finalInning";
import type { BoothLine } from "../types";
import type { Booth } from "./context";
import { color, PRIORITY } from "./context";
import { BREAK_THOUGHT, FINAL_THOUGHT } from "./phrases/thoughts";
import { activePitcherId, teamHits } from "./view";

type BreakFact = keyof typeof BREAK_THOUGHT;
type FinalFact = keyof typeof FINAL_THOUGHT;

/** From here on a pitcher is working on his reserves. */
const MANY_PITCHES = 80;
/** Too few strikeouts to make anything of. */
const MANY_STRIKEOUTS = 6;

/** What is true of the half-inning that just ended, the most telling first. */
export const breakFacts = (booth: Booth, presented: State): BreakFact[] => {
  const next = presented.atBat;
  const team = (1 - next) as 0 | 1;
  const inning = next === 1 ? presented.inning : presented.inning - 1;
  if (inning < 1) return [];
  const runs = presented.inningRuns[team][inning - 1] ?? 0;
  const reached = presented.playLog.filter((p) => p.inning === inning && p.half === team).length;
  const pitcher = activePitcherId(presented, next);
  const log = presented.pitcherGameLog[next].find(({ pitcherId }) => pitcherId === pitcher);
  const [away, home] = presented.score;
  const margin = Math.abs(away - home);
  const facts: [BreakFact, boolean][] = [
    ["noHits", inning >= 6 && booth.memory.logsComplete(presented) && !teamHits(presented, team)],
    ["bigInning", runs >= 4],
    // Two left on is a chance; one is an ordinary inning.
    ["stranded", runs === 0 && reached >= 2],
    // "Ask me again in the ninth" needs a game that may still be close by then.
    ["oneRun", runs === 1 && inning <= 7 && margin <= 3],
    ["strikeouts", (log?.strikeoutsRecorded ?? 0) >= MANY_STRIKEOUTS],
    ["tiring", (presented.pitcherPitchCount?.[next] ?? 0) >= MANY_PITCHES],
    ["tight", inning >= 7 && margin <= 1],
    ["oneSided", inning >= 5 && margin >= 6],
    ["inOrder", runs === 0 && reached === 0 && booth.memory.retiredInARow(next) >= 3],
    ["twoInnings", inning === 2 && next === 0],
    ["early", inning <= 2],
  ];
  return facts.flatMap(([fact, holds]) => (holds ? [fact] : []));
};

/** What is true of the whole game, once it is over. */
export const finalFacts = (state: State): FinalFact[] => {
  const [low, high] = [...state.score].sort((a, b) => a - b);
  const played = finalInning(state);
  const facts: [FinalFact, boolean][] = [
    ["extras", played > 9],
    ["shutout", low === 0 && played === 9],
    ["oneRun", high - low === 1],
    ["slugfest", low >= 7],
    ["runaway", high - low >= 7],
  ];
  return facts.flatMap(([fact, holds]) => (holds ? [fact] : []));
};

/** One thought of Jim's on the first fact he has something new about. Never the same one twice. */
const oneOf = (booth: Booth, banks: (readonly string[])[], maxSeconds: number): BoothLine[] => {
  const { deck } = booth;
  for (const bank of banks) {
    const fresh = bank.filter((line) => !deck.hasTold(line));
    const text = deck.draw(fresh, {}, { by: "color", maxSeconds, strict: true });
    if (!text) continue;
    deck.tell(text);
    return color(text, "calm", PRIORITY.insight);
  }
  return [];
};

export const breakThought = (booth: Booth, presented: State, maxSeconds: number): BoothLine[] =>
  oneOf(
    booth,
    breakFacts(booth, presented).map((fact) => BREAK_THOUGHT[fact]),
    maxSeconds,
  );

/** Nothing after a series was won: that is all anybody will talk about. */
export const finalThought = (booth: Booth, state: State, maxSeconds: number): BoothLine[] => {
  const winner = state.score[0] > state.score[1] ? 0 : 1;
  if (booth.series && clinches(booth.series, winner)) return [];
  return oneOf(
    booth,
    finalFacts(state).map((fact) => FINAL_THOUGHT[fact]),
    maxSeconds,
  );
};
