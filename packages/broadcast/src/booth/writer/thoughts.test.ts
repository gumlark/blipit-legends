import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { beforeAll, describe, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import type { Booth } from "./context";
import { createDeck } from "./deck";
import { createCommentaryWriter } from "./index";
import { createMemory } from "./memory";
import { BREAK_THOUGHT, FINAL_THOUGHT } from "./phrases/thoughts";
import { breakFacts, breakThought, finalFacts, finalThought } from "./thoughts";
import { estimateSeconds } from "./words";

let games: PlayEvent[][];
beforeAll(async () => {
  games = [];
  for (let seed = 1; seed <= 6; seed++) games.push(await playEngineGame(seed));
}, 60_000);

const boothOf = () => ({ deck: createDeck("a game"), memory: createMemory() }) as unknown as Booth;

/** Every break of a game, as the booth comes to it. */
const breaks = (events: PlayEvent[], booth: Booth, at: (state: State) => void) => {
  for (const event of events) {
    booth.memory.watched(event);
    if ("endsHalf" in event && event.endsHalf && !("endsGame" in event && event.endsGame))
      at(event.after);
  }
};

describe("Jim's thoughts by himself", () => {
  it("has one for a good part of the breaks, a different one each time", () => {
    for (const events of games) {
      const booth = boothOf();
      const said: string[] = [];
      let count = 0;
      breaks(events, booth, (state) => {
        count++;
        said.push(...breakThought(booth, state, 8).map(({ text }) => text));
      });
      expect(said.length).toBeGreaterThan(count / 3);
      expect(new Set(said).size).toBe(said.length);
    }
  });

  it("only says what is true of the inning", () => {
    for (const events of games) {
      const booth = boothOf();
      breaks(events, booth, (state) => {
        const facts = breakFacts(booth, state);
        const team = (1 - state.atBat) as 0 | 1;
        const inning = state.atBat === 1 ? state.inning : state.inning - 1;
        const runs = state.inningRuns[team][inning - 1] ?? 0;
        if (facts.includes("bigInning")) expect(runs).toBeGreaterThan(3);
        if (facts.includes("oneRun")) expect(runs).toBe(1);
        if (facts.includes("inOrder") || facts.includes("stranded")) expect(runs).toBe(0);
        expect(facts.includes("early")).toBe(inning <= 2);
        expect(facts.includes("twoInnings")).toBe(inning === 2 && team === 1);
        if (facts.includes("oneRun")) expect(inning).toBeLessThan(8);
        if (facts.includes("tight"))
          expect(Math.abs(state.score[0] - state.score[1])).toBeLessThan(2);
      });
    }
  });

  it("looks back on the game that was played", () => {
    const base = games[0].at(-1)!.after;
    const ended = (score: [number, number], inning = 9) =>
      finalFacts({ ...base, atBat: 1, score, inning });
    expect(ended([4, 3])).toEqual(["oneRun"]);
    expect(ended([0, 1], 12)).toEqual(["extras", "oneRun"]);
    expect(ended([8, 0])).toEqual(["shutout", "runaway"]);
    expect(ended([5, 2])).toEqual([]);
    const said = finalThought(boothOf(), { ...base, score: [4, 3], inning: 9 }, 8);
    expect(FINAL_THOUGHT.oneRun).toContain(said[0].text);
  });

  it("counts the innings that were played, whoever won", () => {
    const visitors = games
      .map((events) => events.at(-1)!.after)
      .filter(({ score, atBat }) => score[0] > score[1] && atBat === 0);
    expect(visitors.length).toBeGreaterThan(0);
    for (const state of visitors) {
      // The simulator has moved on to the next inning by then.
      const played = state.inningRuns[0].length;
      expect(finalFacts(state).includes("extras")).toBe(played > 9);
      const writer = createCommentaryWriter();
      writer.reset(games[0][0].before);
      const event = { kind: "session", seq: 1, before: state, after: state } as PlayEvent;
      const lines = writer.write({
        beat: "final",
        event,
        presented: state,
        available: 30,
        style: "radio",
        significance: 0,
      });
      const said = lines.map(({ text }) => text).join(" ");
      if (played === 9) expect(said).not.toMatch(/took|innings, but/);
    }
  });

  it("leaves the game alone once it has won a series", () => {
    const state: State = { ...games[0].at(-1)!.after, score: [9, 0], inning: 9 };
    const series = { round: "final", number: 4, bestOf: 7, wins: [3, 0] } as const;
    expect(finalThought({ ...boothOf(), series }, state, 8)).toEqual([]);
    expect(
      finalThought({ ...boothOf(), series: { ...series, wins: [2, 1] } }, state, 8),
    ).toHaveLength(1);
  });

  it("stays quiet when there is no time", () => {
    const booth = boothOf();
    breaks(games[0], booth, (state) => expect(breakThought(booth, state, 0.5)).toEqual([]));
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
