import type { State } from "@feat/gameplay/context/index";
import type { PitchReading, PitchRecord } from "@feat/gameplay/context/pitchLocation";
import { describe, expect, it } from "vitest";

import {
  handChange,
  handPickoff,
  handPitch,
  handPlays,
  handState,
  handSteal,
  withRunners,
} from "../testing/handPlays.testHelper";
import { describeSituation, pitchReading, scorebugView, thirdOutView } from "./scorebugView";

describe("scorebugView", () => {
  it("describes a full situation in words", () => {
    const state = handState();
    const [first, , third] = state.lineupOrder[1];
    const view = scorebugView({
      ...state,
      atBat: 1,
      inning: 11,
      score: [4, 3],
      balls: 3,
      strikes: 1,
      outs: 2,
      baseLayout: [1, 0, 1],
      baseRunnerIds: [first, null, third],
      batterIndex: [0, 4],
      pitcherPitchCount: [1, 55],
    });
    expect(describeSituation(view, ["Harbor Kites", "Mesa Foxes"])).toBe(
      "Bottom of the 11th. Harbor Kites 4, Mesa Foxes 3. 3 balls, 1 strike, 2 outs. " +
        "Catcher on first, Second Baseman on third. Shortstop batting. " +
        "Starting Pitcher pitching, 1 pitch.",
    );
  });

  it("keeps an occupied base occupied when the runner is unknown", () => {
    const view = scorebugView({ ...handState(), baseLayout: [0, 1, 0] });
    expect(view.bases[1]).toEqual({ occupied: true, runner: "Runner" });
  });
});

describe("thirdOutView", () => {
  const twoOut = (more: Partial<State> = {}) =>
    withRunners(
      handState({ outs: 2, balls: 2, strikes: 1, pitcherPitchCount: [17, 31], ...more }),
      [true, false, false],
    );

  it("holds the original matchup and pitch count on a pickoff that ends the half", () => {
    const event = handPickoff(twoOut(), { pickoff: { result: "out" } });
    const before = scorebugView(event.before);
    expect(thirdOutView(event)).toMatchObject({
      half: before.half,
      inning: before.inning,
      outs: 3,
      balls: 0,
      strikes: 0,
      batter: before.batter,
      pitcher: before.pitcher,
      pitchCount: 31,
      bases: Array(3).fill({ occupied: false, runner: null }),
    });
  });

  it("holds the finished half with three outs", () => {
    for (const event of [
      handPitch({ before: twoOut(), result: "strikeout" }),
      handPitch({ before: twoOut({ outs: 1 }), result: "double_play" }),
      handSteal(twoOut(), { success: false }),
      // One more scores before somebody is thrown out.
      handPitch({ before: twoOut({ atBat: 1, inning: 4 }), result: "single", outs: 1, runs: 1 }),
    ]) {
      const { before, after } = event;
      expect(after.atBat).not.toBe(before.atBat);
      expect(thirdOutView(event)).toMatchObject({
        inning: before.inning,
        half: before.atBat,
        outs: 3,
        score: after.score,
        final: false,
      });
    }
  });

  it("does not apply to any other event", () => {
    const walkOff = handPitch({ before: twoOut({ inning: 9, atBat: 1 }), result: "homerun" });
    expect(walkOff.endsHalf).toBe(true);
    for (const event of [
      walkOff,
      ...handPlays(twoOut(), { outcome: "ball" }, { result: "single" }, { result: "walk" }),
      handPitch({ before: twoOut({ outs: 0 }), result: "strikeout" }),
      handSteal(twoOut()),
      handPickoff(twoOut()),
      handChange(twoOut(), "pitching_change"),
    ])
      expect(thirdOutView(event)).toBeNull();
  });
});

describe("pitchReading", () => {
  /** A state in which the last pitch was measured, or not. */
  const thrown = (reading?: PitchReading) => ({
    ...withRunners(handState(), [true, false, false]),
    atBatPitches: [{ reading } as PitchRecord],
  });
  const after = thrown({ pitch: "slider", milesPerHour: 86 });

  it("reads a pitch, and the one on which a runner went too", () => {
    expect(pitchReading(handPitch({ after }))).toBe("86 mph Slider");
    expect(pitchReading(handSteal(after))).toBe("86 mph Slider");
  });

  it("has none for a play without a pitch", () => {
    expect(pitchReading(null)).toBeNull();
    expect(pitchReading(handPickoff(after))).toBeNull();
    expect(pitchReading(handChange(after, "pitching_change"))).toBeNull();
  });

  it("omits the pitch reading when the recording has no speed", () => {
    expect(pitchReading(handPitch({ after: thrown() }))).toBeNull();
    expect(pitchReading(handPitch())).toBeNull();
  });
});
