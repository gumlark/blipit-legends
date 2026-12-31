import type { ResolvedPlayerMods, State } from "@feat/gameplay/context/index";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import { ZERO_MODS } from "@feat/gameplay/context/resolvePlayerMods";
import { getRngState, peekSeed, reinitSeed, restoreRng } from "@shared/utils/rng";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeReducer, makeState, mockRandom } from "@test/testHelpers";

import { describePitch } from "./recordPitch";

const last = (state: State) => state.atBatPitches?.at(-1);
const act = (state: State, type: string, payload?: unknown): State =>
  makeReducer().reducer(state, { type, payload });

beforeEach(() => {
  reinitSeed("pitch");
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("recordPitch", () => {
  it.each([
    ["strike", { swung: true, pitchType: "slider" }, "swinging_strike", "slider"],
    ["strike", { swung: false, pitchType: "slider" }, "called_strike", "slider"],
    ["strike", undefined, "called_strike", null],
    ["foul", { pitchType: "changeup" }, "foul", "changeup"],
    ["hit", { battedBallType: "line_drive", pitchType: "fastball" }, "in_play", "fastball"],
    ["bunt_attempt", {}, "in_play", null],
    ["intentional_walk", undefined, "intentional_walk", null],
  ])("records %s %o as %s", (type, payload, outcome, pitchType) => {
    const before = makeState({ balls: 1, strikes: 1, pitchKey: 9, baseLayout: [1, 0, 0] });
    expect(last(act(before, type, payload))).toMatchObject({
      outcome,
      pitchType,
      bunt: type === "bunt_attempt",
      balls: 1,
      strikes: 1,
      pitchKey: 9,
    });
  });

  it.each([
    ["ball", { balls: 1, strikes: 1 }, 0.999],
    ["called_strike", { balls: 1, strikes: 1 }, 0],
    ["ball", { balls: 3, strikes: 2 }, 0.999],
    ["called_strike", { balls: 3, strikes: 2 }, 0],
    ["called_strike", { balls: 0, strikes: 2, outs: 2 }, 0],
    ["ball", { balls: 3, strikes: 0, inning: 9, atBat: 1, baseLayout: [1, 1, 1] }, 0.999],
  ])("tells a taken %s from the count %o", (outcome, situation, roll) => {
    mockRandom(roll);
    const after = act(makeState(situation as Partial<State>), "wait", { pitchType: "fastball" });
    const pitch = last(after)!;
    expect(pitch.outcome).toBe(outcome);
    const farthest = Math.max(Math.abs(pitch.location.x), Math.abs(pitch.location.y));
    expect(farthest <= 1).toBe(outcome === "called_strike");
  });

  it("names the batter and pitcher of the pitch, not the next ones", () => {
    const before = makeState({
      strikes: 2,
      outs: 2,
      lineupOrder: [["a1", "a2"], ["h1"]],
      rosterPitchers: [["ap"], ["hp"]],
      handednessByTeam: [
        { a1: "S", ap: "R" },
        { h1: "R", hp: "L" },
      ],
    });
    const after = act(before, "strike", { swung: true });
    expect(after.atBat).toBe(1);
    expect(last(after)).toMatchObject({
      batterId: "a1",
      pitcherId: "hp",
      batterSide: "R",
      pitcherHand: "L",
    });
  });

  it("collects one at-bat, keeps it once finished, and starts over with the next", () => {
    let state = makeState();
    state = act(state, "strike", { swung: true });
    state = act(state, "foul", {});
    state = act(state, "foul", {});
    state = act(state, "strike", { swung: true });
    expect(state.strikes).toBe(0);
    expect(state.atBatPitches?.map((p) => p.strikes)).toEqual([0, 1, 2, 2]);
    state = act(state, "foul", {});
    expect(state.atBatPitches).toHaveLength(1);
  });

  it("leaves the list alone for steals and decisions", () => {
    mockRandom(0);
    const thrown = act(makeState({ baseLayout: [1, 0, 0] }), "foul", {});
    const stolen = act(thrown, "steal_attempt", { successPct: 100, base: 0 });
    expect(stolen.pitchKey).toBe(thrown.pitchKey + 1);
    expect(stolen.atBatPitches).toBe(thrown.atBatPitches);
    expect(act(thrown, "skip_decision").atBatPitches).toBe(thrown.atBatPitches);
  });

  it("is empty in a new game", () => {
    expect(createFreshGameState(["A", "B"]).atBatPitches).toEqual([]);
    expect(act(act(makeState(), "foul", {}), "reset").atBatPitches).toEqual([]);
  });

  it("gives the same record when the same pitch is applied twice", () => {
    const before = Object.freeze(
      makeState({ strikes: 1, atBatPitches: Object.freeze([]) as never }),
    );
    const position = getRngState()!;
    const once = act(before, "wait", { pitchType: "curveball" });
    restoreRng(position);
    expect(act(before, "wait", { pitchType: "curveball" })).toEqual(once);
  });

  it("does not depend on the game's random position", () => {
    // React may run the reducer twice for one action, by which time the game has drawn more.
    const before = makeState({ strikes: 1 });
    const once = act(before, "hit", { battedBallType: "line_drive", pitchType: "fastball" });
    const twice = act(before, "hit", { battedBallType: "line_drive", pitchType: "fastball" });
    expect(twice.atBatPitches).toEqual(once.atBatPitches);
  });

  it("tells a handler the same location beforehand that it stores afterwards", () => {
    const before = makeState({ balls: 2 });
    const action = { type: "hit", payload: { battedBallType: "pop_up", pitchType: "slider" } };
    const foretold = describePitch(before, action, "in_play");
    expect(last(act(before, action.type, action.payload))).toEqual(foretold);
  });

  it("keeps one list when a pinch hitter comes in mid-count, naming each batter", () => {
    let state = makeState({
      lineupOrder: [["a1"], ["h1"]],
      rosterBench: [["b1"], []],
      handednessByTeam: [{ a1: "R", b1: "L" }, {}],
    });
    state = act(state, "foul", {});
    state = act(state, "make_substitution", {
      teamIdx: 0,
      kind: "batter",
      lineupIdx: 0,
      benchPlayerId: "b1",
    });
    state = act(state, "foul", {});
    expect(state.atBatPitches?.map((p) => [p.batterId, p.batterSide, p.strikes])).toEqual([
      ["a1", "R", 0],
      ["b1", "L", 1],
    ]);
  });

  it("uses the pitching team's control and tiredness", () => {
    const spread = (pitcher: Partial<ResolvedPlayerMods>, pitches: number, team: 0 | 1 = 1) => {
      const mods = { ...ZERO_MODS, ...pitcher };
      const xs = Array.from({ length: 1500 }, (_, pitchKey) => {
        const before = makeState({
          pitchKey,
          rosterPitchers: [["ap"], ["hp"]],
          resolvedMods: team === 1 ? [{}, { hp: mods }] : [{ ap: mods }, {}],
          pitcherPitchCount: team === 1 ? [0, pitches] : [pitches, 0],
        });
        return Math.abs(describePitch(before, { type: "wait" }, "ball").location.x);
      });
      return xs.reduce((sum, x) => sum + x, 0) / xs.length;
    };
    const fresh = spread({}, 0);
    expect(spread({ controlMod: -20 }, 0)).toBeGreaterThan(fresh);
    expect(spread({ controlMod: 20 }, 0)).toBeLessThan(fresh);
    expect(spread({}, 200)).toBeGreaterThan(fresh);
    expect(spread({ controlMod: -20 }, 200, 0)).toBe(fresh);
  });

  it("works without a seed and does not start one", async () => {
    vi.resetModules();
    const rng = await import("@shared/utils/rng");
    const { recordPitch } = await import("./recordPitch");
    const state = makeState();
    expect(recordPitch(state, { type: "foul" }, state).atBatPitches).toHaveLength(1);
    expect(rng.peekSeed()).toBeNull();
    expect(rng.getRngState()).toBeNull();
  });

  it("draws the same random numbers for a hit whatever the pitch type", () => {
    // The type steers where the ball goes, so the play itself may differ.
    const drawn = (payload: object) => {
      reinitSeed("hit");
      makeReducer().reducer(makeState(), { type: "hit", payload });
      return getRngState();
    };
    const payload = { battedBallType: "line_drive", strategy: "balanced" };
    expect(drawn({ ...payload, pitchType: "slider" })).toEqual(drawn(payload));
  });
});
