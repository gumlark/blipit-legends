import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { makeNamedMatchup } from "../testing/transcript";
import type { Booth } from "./context";
import { createDeck } from "./deck";
import { createMemory } from "./memory";
import { BREAK_THOUGHT, FINAL_THOUGHT } from "./phrases/thoughts";
import { breakThought, finalFacts, finalThought } from "./thoughts";
import { estimateSeconds } from "./words";

const initial = makeNamedMatchup(4);
const boothOf = () => ({ deck: createDeck("a game"), memory: createMemory() }) as unknown as Booth;

describe("Jim's thoughts by himself", () => {
  it("looks back on the game that was played", () => {
    const base = initial;
    const ended = (score: [number, number], inning = 9) =>
      finalFacts({ ...base, atBat: 1, score, inning });
    expect(ended([4, 3])).toEqual(["oneRun"]);
    expect(ended([0, 1], 12)).toEqual(["extras", "oneRun"]);
    expect(ended([8, 0])).toEqual(["shutout", "runaway"]);
    expect(ended([5, 2])).toEqual([]);
    const said = finalThought(boothOf(), { ...base, score: [4, 3], inning: 9 }, 8);
    expect(FINAL_THOUGHT.oneRun).toContain(said[0].text);
  });

  it("leaves the game alone once it has won a series", () => {
    const state: State = { ...initial, score: [9, 0], inning: 9 };
    const series = { round: "final", number: 4, bestOf: 7, wins: [3, 0] } as const;
    expect(finalThought({ ...boothOf(), series }, state, 8)).toEqual([]);
    expect(
      finalThought({ ...boothOf(), series: { ...series, wins: [2, 1] } }, state, 8),
    ).toHaveLength(1);
  });

  it("stays quiet when there is no time", () => {
    // The top of the first has just ended, so there is at least that it is early.
    const state: State = { ...initial, atBat: 1, inning: 1 };
    expect(breakThought(boothOf(), state, 8)).toHaveLength(1);
    expect(breakThought(boothOf(), state, 0.5)).toEqual([]);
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
