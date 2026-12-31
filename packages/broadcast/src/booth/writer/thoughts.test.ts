import type { State } from "@feat/gameplay/context/index";
import { createPitcherLogEntry } from "@feat/gameplay/context/pitcherLog";
import { describe, expect, it } from "vitest";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import { handPlays, handState } from "../../testing/handPlays.testHelper";
import type { Booth } from "./context";
import { createDeck } from "./deck";
import { createMemory } from "./memory";
import { BREAK_THOUGHT, FINAL_THOUGHT } from "./phrases/thoughts";
import { breakFacts, breakThought, finalFacts, finalThought } from "./thoughts";
import { estimateSeconds } from "./words";

const boothOf = () => ({ deck: createDeck("a game"), memory: createMemory() }) as unknown as Booth;
const over = (more: Partial<State>) => handState({ gameOver: true, ...more });

const out: HandPitch = { result: "ground_out" };
const single: HandPitch = { result: "single" };
const homer: HandPitch = { result: "homerun" };

/** The booth and the board once this half inning is done. */
const afterHalf = (plays: HandPitch[], more: Partial<State> = {}): [Booth, State] => {
  const booth = boothOf();
  const events = handPlays(handState(more), ...plays);
  events.forEach((event) => booth.memory.watched(event));
  expect(events.at(-1)).toMatchObject({ endsHalf: true });
  return [booth, events.at(-1)!.after];
};

describe("Jim's thoughts by himself", () => {
  // Enough batters before, so that the book goes back to the first inning.
  const earlier = (inning: number): Partial<State> => ({
    inning,
    outLog: Array.from({ length: inning * 6 }, () => ({ team: 0, batterNum: 1, playerId: "x" })),
  });

  it.each<[of: string, facts: string[], plays: HandPitch[], more?: Partial<State>]>([
    ["three up and three down in the first", ["inOrder", "early"], [out, out, out]],
    ["two left on", ["stranded", "early"], [single, single, out, out, out]],
    ["one left on", ["early"], [single, out, out, out]],
    ["one run", ["oneRun", "early"], [homer, out, out, out]],
    ["four runs", ["bigInning"], [homer, homer, homer, homer, out, out, out], { inning: 4 }],
    [
      "the end of the second",
      ["inOrder", "twoInnings", "early"],
      [out, out, out],
      { inning: 2, atBat: 1 },
    ],
    ["the middle of the second", ["inOrder", "early"], [out, out, out], { inning: 2 }],
    [
      "a close game in the seventh",
      ["tight"],
      [single, out, out, out],
      { inning: 7, score: [2, 3] },
    ],
    [
      "one run late in a close game",
      ["tight"],
      [homer, out, out, out],
      { inning: 8, score: [2, 3] },
    ],
    [
      "one run that changes nothing",
      ["oneSided"],
      [homer, out, out, out],
      { inning: 5, score: [0, 8] },
    ],
    [
      "nobody with a hit yet",
      ["noHits", "inOrder"],
      [out, out, out],
      { ...earlier(6), score: [0, 3] },
    ],
  ])("only says what is true of the inning: %s", (_, facts, plays, more) => {
    expect(breakFacts(...afterHalf(plays, more))).toEqual(facts);
  });

  it("knows a pitcher who is tired, and one with many strikeouts", () => {
    const [booth, state] = afterHalf([single, out, out, out], { inning: 4 });
    expect(breakFacts(booth, { ...state, pitcherPitchCount: [0, 79] })).toEqual([]);
    expect(breakFacts(booth, { ...state, pitcherPitchCount: [0, 80] })).toEqual(["tiring"]);
    const [pitcher] = state.rosterPitchers[1];
    const after = (strikeoutsRecorded: number): State => {
      const log = { ...createPitcherLogEntry(1, pitcher, state), strikeoutsRecorded };
      return { ...state, pitcherGameLog: [[], [log]] };
    };
    expect(breakFacts(booth, after(5))).toEqual([]);
    expect(breakFacts(booth, after(6))).toEqual(["strikeouts"]);
  });

  it("has a different one each time, until there are none left", () => {
    const [booth, state] = afterHalf([out, out, out]);
    const bank: readonly string[] = [...BREAK_THOUGHT.inOrder, ...BREAK_THOUGHT.early];
    const said = bank.map(() => breakThought(booth, state, 8)[0].text);
    expect([...said].sort()).toEqual([...bank].sort());
    expect(breakThought(booth, state, 8)).toEqual([]);
  });

  it("looks back on the game that was played", () => {
    const ended = (score: [number, number], inning = 9) =>
      finalFacts(over({ atBat: 1, score, inning }));
    expect(ended([4, 3])).toEqual(["oneRun"]);
    expect(ended([0, 1], 12)).toEqual(["extras", "oneRun"]);
    expect(ended([8, 0])).toEqual(["shutout", "runaway"]);
    expect(ended([5, 2])).toEqual([]);
    const said = finalThought(boothOf(), over({ atBat: 1, score: [4, 3], inning: 9 }), 8);
    expect(FINAL_THOUGHT.oneRun).toContain(said[0].text);
  });

  it("leaves the game alone once it has won a series", () => {
    const state = over({ atBat: 1, score: [9, 0], inning: 9 });
    const series = { round: "final", number: 4, bestOf: 7, wins: [3, 0] } as const;
    expect(finalThought({ ...boothOf(), series }, state, 8)).toEqual([]);
    expect(
      finalThought({ ...boothOf(), series: { ...series, wins: [2, 1] } }, state, 8),
    ).toHaveLength(1);
  });

  it("stays quiet when there is no time", () => {
    const [booth, state] = afterHalf([out, out, out]);
    expect(breakThought(booth, state, 0.5)).toEqual([]);
    expect(breakThought(booth, state, 8)).toHaveLength(1);
  });

  it("keeps each of them to one breath, without a name or a number to fill in", () => {
    const lines = [...Object.values(BREAK_THOUGHT), ...Object.values(FINAL_THOUGHT)].flat();
    expect(new Set(lines).size).toBe(lines.length);
    for (const line of lines) {
      expect(line).toMatch(/^[A-Z][^{}\d]*[.!?]$/);
      expect(estimateSeconds(line), line).toBeLessThan(6.5);
    }
  });
});
