import type { GameAction, State } from "@feat/gameplay/context/index";
import { backfillRestoredState } from "@feat/gameplay/context/initialState";
import { resolvePitch } from "@feat/gameplay/context/pitchResolutionPipeline";
import { getRngState, peekSeed, reinitSeed, restoreRng, restoreSeed } from "@shared/utils/rng";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeReducer, makeState } from "@test/testHelpers";

import * as recording from "./recordPitch";

/** Plays `pitches` more pitches the way the app does. */
const playOn = (start: State, pitches: number): { state: State; seen: State[]; logs: string[] } => {
  const { reducer, logs } = makeReducer();
  let state = start;
  const seen: State[] = [];
  const dispatch = (action: GameAction) => {
    state = reducer(state, action);
    seen.push(state);
  };
  for (let i = 0; i < pitches && !state.gameOver; i++)
    resolvePitch({
      currentState: state,
      effectiveStrategy: "balanced",
      onePitchMod: null,
      dispatch,
    });
  return { state, seen, logs };
};

beforeEach(() => {
  reinitSeed("pitch");
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("pitch locations over whole games", () => {
  const RECORDED_GAMES = 5;
  const NO_LIMIT = 3000;

  it("agrees with every call, and never holds more than one at-bat", () => {
    for (let game = 0; game < RECORDED_GAMES; game++) {
      reinitSeed(`game${game}`);
      const { state, seen } = playOn(makeState(), NO_LIMIT);
      expect(state.gameOver).toBe(true);
      for (const { atBatPitches = [] } of seen) {
        const [first] = atBatPitches;
        expect([first.balls, first.strikes]).toEqual([0, 0]);
        expect(new Set(atBatPitches.map((p) => p.batterId)).size).toBe(1);
        const { outcome, location, pitchType } = atBatPitches.at(-1)!;
        const farthest = Math.max(Math.abs(location.x), Math.abs(location.y));
        expect(pitchType).not.toBeNull();
        if (outcome === "called_strike") expect(farthest).toBeLessThanOrEqual(1);
        if (outcome === "ball") expect(farthest).toBeGreaterThan(1);
      }
    }
  });

  it("changes nothing else in the game", () => {
    const play = (seed: string) => {
      reinitSeed(seed);
      const { state, logs } = playOn(makeState({ gameInstanceId: "game_1" }), NO_LIMIT);
      const { atBatPitches, ...game } = state;
      return { atBatPitches, everythingElse: { game, logs, random: getRngState() } };
    };
    const seeds = Array.from({ length: 25 }, (_, i) => `unchanged${i}`);
    const recorded = seeds.map(play);
    const record = vi.spyOn(recording, "recordPitch").mockImplementation((_b, _a, after) => after);
    const plain = seeds.map(play);
    expect(record).toHaveBeenCalled();
    expect(plain.every((game) => game.atBatPitches === undefined)).toBe(true);
    expect(recorded.every((game) => game.atBatPitches?.length)).toBe(true);
    expect(recorded.map((g) => g.everythingElse)).toEqual(plain.map((g) => g.everythingElse));
  });

  it("resumes a save mid at-bat to the same pitches and the same game", () => {
    const start = makeState({ gameInstanceId: "game_1" });
    const middle = playOn(start, 101).seen.find((s, i) => i > 60 && s.balls + s.strikes > 1)!;
    // Replay to that exact pitch so the saved random position matches it.
    reinitSeed("pitch");
    const { reducer } = makeReducer();
    let state = start;
    while (state.pitchKey !== middle.pitchKey)
      resolvePitch({
        currentState: state,
        effectiveStrategy: "balanced",
        onePitchMod: null,
        dispatch: (action) => (state = reducer(state, action)),
      });
    expect(state).toEqual(middle);
    const saved = JSON.stringify({
      state,
      rngState: getRngState(),
      seed: peekSeed()!.toString(36),
    });
    const uninterrupted = playOn(state, NO_LIMIT);

    const resume = (raw: { state: State; rngState: number; seed: string }) => {
      reinitSeed("other");
      restoreSeed(raw.seed);
      restoreRng(raw.rngState);
      return playOn(backfillRestoredState(raw.state), NO_LIMIT);
    };
    const resumed = resume(JSON.parse(saved));
    const pitches = ({ seen }: { seen: State[] }) => seen.map((s) => s.atBatPitches);
    expect(pitches(resumed)).toEqual(pitches(uninterrupted));
    expect(resumed.state.score).toEqual(uninterrupted.state.score);

    // A save written before locations existed plays out exactly the same.
    const old = JSON.parse(saved);
    delete old.state.atBatPitches;
    const fromOldSave = resume(old);
    expect(fromOldSave.seen[0].atBatPitches).toHaveLength(1);
    expect(fromOldSave.state).toEqual(resumed.state);
  });
});
