import type { PlayEvent } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { handPitch, handPlays, handState } from "../testing/handPlays.testHelper";
import type { Highlight } from "./bestPlays";
import { joinsPartway, pickHighlights, rememberPlays } from "./bestPlays";
import { buildReel } from "./buildReel";
import { describeHighlight, scorebugThen } from "./describe";
import { FIRST, SECOND, story, THIRD } from "./story.testHelper";

/** Fed one play at a time, the way a game arrives. */
const remembered = (events: readonly PlayEvent[]) =>
  events.reduce<readonly Highlight[]>((known, event) => rememberPlays(known, [event]), []);
const seqs = (plays: readonly PlayEvent[]) => plays.map(({ seq }) => seq);
const picked = (events: readonly PlayEvent[]) => seqs(pickHighlights(remembered(events)));

const eventful = story(
  { inning: 1, atBat: 0, score: [0, 0], result: "homerun" },
  { inning: 1, atBat: 1, score: [1, 0], result: "homerun" },
  { inning: 2, atBat: 1, score: [1, 1], result: "double", on: SECOND },
  { inning: 3, atBat: 0, score: [1, 2], result: "double", on: SECOND },
  // Ahead for good, though there was little to see.
  { inning: 4, atBat: 1, score: [2, 2], result: "ground_out", on: THIRD, runs: 1 },
  { inning: 5, atBat: 0, score: [2, 3], result: "strikeout", on: [true, true, false], already: 2 },
  { inning: 6, atBat: 1, score: [2, 3], result: "triple", on: FIRST },
  { inning: 7, atBat: 0, score: [2, 4], result: "double" },
  { inning: 7, atBat: 1, score: [2, 4], result: "homerun" },
  { inning: 8, atBat: 0, score: [2, 5], result: "double_play", on: FIRST },
  { inning: 8, atBat: 1, score: [2, 5], result: "homerun" },
  { inning: 9, atBat: 0, score: [2, 6], result: "fly_out", already: 2 },
);
const [walkOff] = story({
  ...{ inning: 9, atBat: 1, score: [3, 2], result: "double", on: [false, true, true] },
});

describe("choosing highlights", () => {
  it("offers eight plays of a full game, in order, with the deciding one and the last out", () => {
    expect(picked(eventful)).toEqual([1, 2, 3, 4, 5, 9, 11, 12]);
  });

  it("fills up to five with lesser plays when there was little to see", () => {
    const quiet = story(
      { inning: 2, atBat: 0, score: [0, 0], result: "single" },
      { inning: 2, atBat: 1, score: [0, 0], result: "single" },
      { inning: 3, atBat: 0, score: [0, 0], result: "single" },
      { inning: 6, atBat: 1, score: [0, 0], result: "single", on: THIRD },
      { inning: 8, atBat: 0, score: [0, 1], result: "double" },
      { inning: 9, atBat: 0, score: [0, 1], result: "pop_out", already: 2 },
    );
    expect(picked(quiet)).toEqual([1, 2, 4, 5, 6]);
  });

  it("does not fill up with strikeouts", () => {
    const strikeout = { atBat: 0, score: [0, 1], result: "strikeout" } as const;
    const duel = story(
      { inning: 1, atBat: 1, score: [0, 0], result: "homerun" },
      ...[4, 5, 6, 7, 8].map((inning) => ({
        ...strikeout,
        score: [0, 1] as [number, number],
        inning,
      })),
      { inning: 9, atBat: 0, score: [0, 1], result: "ground_out", already: 2 },
    );
    // The late ones were the tense ones.
    expect(picked(duel)).toEqual([1, 5, 6, 7]);
  });

  it("shows no play without a run in place of one that tied the game or took the lead", () => {
    const double = { atBat: 0, result: "double" } as const;
    const events = story(
      { inning: 1, atBat: 0, score: [0, 0], result: "homerun" },
      { inning: 2, atBat: 1, score: [1, 0], result: "single", on: THIRD },
      { inning: 3, atBat: 1, score: [1, 1], result: "homerun" },
      ...[7, 7, 7, 8, 8, 8].map((inning) => ({
        ...double,
        score: [1, 2] as [number, number],
        inning,
      })),
      { inning: 9, atBat: 0, score: [1, 2], result: "fly_out", already: 2 },
    );
    expect(picked(events)).toEqual([1, 2, 3, 4, 5, 6, 7, 10]);
  });

  it("knows when it missed the start of a game", () => {
    const session = (before = handState()): PlayEvent => ({
      ...{ kind: "session", seq: 1, before, after: before },
      ...{ inning: before.inning, battingTeam: before.atBat },
    });
    const later = handState({ inning: 5 });
    expect(joinsPartway(false, [session()])).toBe(false);
    expect(joinsPartway(false, [session(later)])).toBe(true);
    expect(joinsPartway(true, [handPitch({ before: later })])).toBe(true);
    expect(joinsPartway(true, [handPitch({ before: later }), session()])).toBe(false);
  });

  it("leaves out errors, walks and grounders that brought nobody home", () => {
    const late = { inning: 8, atBat: 0, score: [1, 2] as [number, number], on: FIRST } as const;
    const events = story(
      { ...late, result: "reached_on_error" },
      { ...late, result: "walk" },
      { ...late, result: "ground_out" },
      { ...late, result: "fielders_choice" },
      { ...late, result: "reached_on_error", on: THIRD },
      { ...late, result: "walk", on: [true, true, true] },
    );
    expect(seqs(remembered(events))).toEqual([5, 6]);
  });

  it("starts over with a new or restored game and never keeps too many", () => {
    const singles = handPlays(handState(), ...Array(45).fill({ result: "single" }));
    const known = remembered(singles);
    expect(known).toHaveLength(40);
    const before = handState();
    const session: PlayEvent = {
      ...{ kind: "session", seq: 900, before, after: before, inning: 1, battingTeam: 0 },
    };
    expect(rememberPlays(known, [session])).toEqual([]);
    expect(rememberPlays(known, [singles[0], session, ...eventful])).toEqual(
      rememberPlays([], eventful),
    );
    expect(pickHighlights([])).toEqual([]);
  });
});

describe("the reel", () => {
  it("shows each play from before the pitch until after its outcome", () => {
    const plays = [eventful[0], eventful[5], eventful[11]];
    const reel = buildReel(remembered(plays));
    expect(reel.map(({ script }) => script.event)).toEqual(plays);
    for (const { script, from, to, rate } of reel) {
      expect(from).toBeLessThan(script.highlight[0] + 0.001);
      expect(to).toBeGreaterThan(script.revealAt);
      expect(to).toBeLessThanOrEqual(script.duration);
      expect(rate).toBe(1);
      // No other picture flashes by before the pitch.
      expect(script.shots.filter(({ t }) => t > from && t <= script.highlight[0])).toEqual([]);
    }
  });

  it("keeps the score of the moment, before and after the outcome", () => {
    expect(scorebugThen(walkOff, false)).toMatchObject({ score: [3, 2], inning: 9, half: 1 });
    expect(scorebugThen(walkOff, true).score).toEqual([3, 4]);
    // The half that is over, and not the one after it.
    const inningOver = eventful[5];
    expect(scorebugThen(inningOver, false)).toMatchObject({ inning: 5, half: 0, outs: 2 });
    expect(scorebugThen(inningOver, true)).toMatchObject({ inning: 5, half: 0, outs: 3 });
  });

  it("names every play, and only a home win on the last swing is a walk-off", () => {
    const named = [eventful[0], eventful[3], eventful[5], eventful[11], walkOff].map((play) => {
      const { inning, title, detail } = describeHighlight(play, true);
      return [inning, title, detail];
    });
    expect(named).toEqual([
      ["Top of the 1st", "Solo home run", "Catcher"],
      ["Top of the 3rd", "Double", "Catcher, 1 run scores"],
      ["Top of the 5th", "Strikeout", "Starting Pitcher strikes out Catcher"],
      ["Top of the 9th", "Final out: fly out", "Catcher batting"],
      ["Bottom of the 9th", "Walk-off double", "Catcher, 2 runs score"],
    ]);
    expect(describeHighlight(walkOff, false)).toEqual({
      inning: "Bottom of the 9th",
      title: null,
      detail: "Catcher batting",
    });
  });
});
