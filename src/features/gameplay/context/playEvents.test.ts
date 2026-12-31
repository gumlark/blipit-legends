import type { GameAction, State } from "@feat/gameplay/context/index";
import type { PitchEvent, PlayEvent, StealEvent } from "@feat/gameplay/context/playEvents";
import {
  derivePlayEvent,
  PLAY_EVENT_BUFFER,
  withPlayEvents,
} from "@feat/gameplay/context/playEvents";
import reducerFactory from "@feat/gameplay/context/reducer";
import { appLog } from "@shared/utils/logger";
import { restoreRng } from "@shared/utils/rng";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

const apply = (state: State, action: GameAction): PlayEvent | null => {
  const next = reducerFactory(() => {})(state, action);
  return derivePlayEvent(state, action, next, 1);
};

/** Repeats an action over many PRNG states and keeps the first event that matches. */
const findOutcome = (state: State, action: GameAction, match: (e: PitchEvent) => boolean) => {
  for (let i = 0; i < 4000; i++) {
    restoreRng(i * 104729);
    const event = apply(state, action);
    if (event?.kind === "pitch" && match(event)) return event;
  }
  throw new Error("outcome never occurred");
};

describe("derivePlayEvent on specific plays", () => {
  afterEach(() => restoreRng(0));

  describe("a lineup change", () => {
    const on = (state: State, teamIdx: 0 | 1, lineupIdx: number) => {
      const payload = {
        teamIdx,
        lineupIdx,
        kind: "batter" as const,
        benchPlayerId: state.rosterBench[teamIdx][0],
      };
      const sim = { game: state, events: [], nextSeq: 1 };
      const step = withPlayEvents(reducerFactory(() => {}));
      return step(sim, { type: "make_substitution", payload }).events[0];
    };
    const fresh = makeMatchupState();
    const [first, second] = fresh.lineupOrder[0];
    const onSecond: State = {
      ...fresh,
      baseLayout: [0, 1, 0],
      baseRunnerIds: [null, first, null],
    };

    it("is a pinch runner when the player replaced is on base", () => {
      expect(on(onSecond, 0, 0)).toMatchObject({
        kind: "pinch_runner",
        team: 0,
        base: 1,
        outId: first,
        inId: fresh.rosterBench[0][0],
      });
    });

    it("is a pinch hitter for anybody else", () => {
      expect(on(onSecond, 0, 1)).toMatchObject({ kind: "pinch_hitter", outId: second });
      expect(on(onSecond, 1, 0).kind).toBe("pinch_hitter");
      // A name left behind on an empty base is nobody to run for.
      expect(on({ ...onSecond, baseLayout: [0, 0, 0] }, 0, 0).kind).toBe("pinch_hitter");
    });
  });

  const withRunners = (first: boolean, second: boolean, third: boolean, extra = {}): State => {
    const base = makeMatchupState();
    const ids = base.lineupOrder[0];
    return {
      ...base,
      batterIndex: [4, 0],
      baseLayout: [first ? 1 : 0, second ? 1 : 0, third ? 1 : 0],
      baseRunnerIds: [first ? ids[3] : null, second ? ids[2] : null, third ? ids[1] : null],
      ...extra,
    };
  };
  const grounder: GameAction = {
    type: "hit",
    payload: { battedBallType: "hard_grounder", strategy: "balanced" },
  };

  it("turns two when the double play ends the half-inning", () => {
    const state = withRunners(true, false, true, { outs: 1 });
    const e = findOutcome(state, grounder, (ev) => ev.result === "double_play");
    expect(e.endsHalf).toBe(true);
    expect(e.moves.filter((m) => m.to === "out").map((m) => m.outAt)).toEqual([1, 0]);
  });

  it("forces the lead runner on a fielder's choice", () => {
    const state = withRunners(true, true, true);
    const e = findOutcome(state, grounder, (ev) => ev.result === "fielders_choice");
    const [b1, b2, b3] = state.baseRunnerIds;
    expect(e.moves).toContainEqual({ playerId: b3, from: 2, to: "home" });
    expect(e.moves).toContainEqual({ playerId: b2, from: 1, to: 2 });
    expect(e.moves).toContainEqual({ playerId: b1, from: 0, to: "out", outAt: 1 });
    expect(e.moves).toContainEqual({ playerId: e.batterId, from: "batter", to: 0 });
  });

  it("says where a force away from second was made", () => {
    const state = withRunners(true, true, true);
    const e = findOutcome(
      state,
      { type: "hit", payload: { battedBallType: "weak_grounder", strategy: "balanced" } },
      (ev) =>
        ev.result === "fielders_choice" && ev.moves.some((m) => m.from === 2 && m.to === "out"),
    );
    const fromThird = { playerId: state.baseRunnerIds[2], from: 2, to: "out", outAt: 3 };
    expect(e.moves).toContainEqual(fromThird);
    expect(e.runs).toBe(0);
  });

  it("tells an error from a hit, with nobody out", () => {
    const e = findOutcome(makeMatchupState(), grounder, (ev) => ev.result === "reached_on_error");
    expect(e).toMatchObject({ outs: 0, outcome: "in_play" });
    expect(e.moves).toHaveLength(1);
    expect(e.moves[0].to).not.toBe("out");
  });

  it("calls a low ball caught before it bounced a liner, not a grounder or a fly", () => {
    const e = findOutcome(
      makeMatchupState(),
      { type: "hit", payload: { battedBallType: "weak_grounder", strategy: "balanced" } },
      (ev) => ev.after.lastBattedBall?.caught ?? false,
    );
    expect(e).toMatchObject({ contact: "line_drive", result: "line_out", outs: 1 });
  });

  it("scores the runner from third on a sacrifice fly", () => {
    const fly = { type: "hit", payload: { battedBallType: "deep_fly", strategy: "balanced" } };
    const e = findOutcome(
      withRunners(false, false, true),
      fly,
      (ev) => ev.result === "sacrifice_fly",
    );
    expect(e.moves.map((m) => m.to)).toEqual(["home", "out"]);
  });

  it("distinguishes a sacrifice bunt from a popped-up bunt with a runner on first", () => {
    const bunt = { type: "bunt_attempt", payload: { strategy: "balanced" } };
    const state = withRunners(true, false, false);
    const sac = findOutcome(state, bunt, (ev) => ev.result === "sacrifice_bunt");
    expect(sac.moves[0]).toMatchObject({ from: 0, to: 1 });
    const popped = findOutcome(state, bunt, (ev) => ev.result === "bunt_out");
    expect(popped.moves[0]).toMatchObject({ from: 0, to: 0 });
  });

  it("reports the base where a runner is caught stealing", () => {
    restoreRng(1);
    const e = apply(withRunners(false, true, false), {
      type: "steal_attempt",
      payload: { base: 1, successPct: 0 },
    });
    expect(e).toMatchObject({ kind: "steal", success: false, outs: 1 });
    expect((e as StealEvent).moves[0]).toMatchObject({ from: 1, to: "out", outAt: 2 });
  });

  it("ignores decision prompts and one-pitch modifiers", () => {
    const state = makeMatchupState();
    expect(apply(state, { type: "set_pending_decision", payload: { kind: "bunt" } })).toBeNull();
    expect(apply(state, { type: "set_one_pitch_modifier", payload: "take" })).toBeNull();
  });

  it("keeps the game's result when a move cannot be described", () => {
    const logged = vi.spyOn(appLog, "error").mockImplementation(() => {});
    const before = makeMatchupState();
    const after = { ...before, outs: 1 };
    // A steal without its payload: the game accepted it, but nobody knows who ran.
    const sim = withPlayEvents(() => after)({ game: before, events: [], nextSeq: 4 }, {
      type: "steal_attempt",
    } as GameAction);
    expect(sim.game).toBe(after);
    expect(sim.nextSeq).toBe(5);
    expect(sim.events).toMatchObject([{ kind: "session", seq: 4, after }]);
    expect(logged).toHaveBeenCalledOnce();
  });

  it("bounds the event buffer", () => {
    const step = withPlayEvents(reducerFactory(() => {}));
    let sim = { game: makeMatchupState(), events: [] as PlayEvent[], nextSeq: 1 };
    for (let i = 0; i < PLAY_EVENT_BUFFER + 20; i++) sim = step(sim, { type: "foul" });
    expect(sim.events).toHaveLength(PLAY_EVENT_BUFFER);
    expect(sim.events[PLAY_EVENT_BUFFER - 1].seq).toBe(PLAY_EVENT_BUFFER + 20);
  });
});
