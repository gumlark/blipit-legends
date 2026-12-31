import { describe, expect, it } from "vitest";

import {
  handChange,
  handPickoff,
  handPitch,
  handPlays,
  handState,
  handSteal,
  withRunners,
} from "./handPlays.testHelper";

describe("plays written by hand", () => {
  it("score the runners that an ordinary hit brings in", () => {
    const { runs, after, outs } = handPitch({
      before: withRunners(handState(), [true, true, true]),
      result: "single",
    });
    expect([runs, outs, after.score, after.baseLayout]).toEqual([1, 0, [1, 0], [1, 1, 1]]);
    expect(after.batterIndex).toEqual([1, 0]);
  });

  it("forces only the runners who have to go on a walk", () => {
    const { runs, after } = handPitch({
      before: withRunners(handState(), [true, false, true]),
      result: "walk",
    });
    expect([runs, after.baseLayout]).toEqual([0, [1, 1, 1]]);
  });

  it("name the runners who stay where they are", () => {
    const before = withRunners(handState(), [false, true, false]);
    const { moves, outs, after } = handPitch({ before, result: "strikeout" });
    expect(moves.map(({ from, to }) => [from, to])).toEqual([
      [1, 1],
      ["batter", "out"],
    ]);
    expect([outs, after.baseLayout]).toEqual([1, [0, 1, 0]]);
  });

  it("go over to the other side after three outs, and end the game in the ninth", () => {
    const outs = { result: "strikeout" } as const;
    const plays = handPlays(handState(), outs, { result: "double" }, outs, outs, outs);
    expect(plays.map((play) => "endsHalf" in play && play.endsHalf)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(plays[4].before).toMatchObject({ inning: 1, atBat: 1, outs: 0, baseLayout: [0, 0, 0] });

    const last = handPitch({
      before: handState({ inning: 9, atBat: 1, outs: 2, score: [3, 1] }),
      result: "fly_out",
    });
    expect([last.endsGame, last.after.gameOver]).toEqual([true, true]);
    // The game itself also moves on to an inning that nobody plays.
    expect(last.after).toMatchObject({ inning: 10, atBat: 0, outs: 0 });
    const winner = handPitch({
      before: handState({ inning: 9, atBat: 1, score: [1, 1] }),
      result: "homerun",
    });
    expect([winner.endsGame, winner.after.score]).toEqual([true, [1, 2]]);
  });

  it("count balls and strikes until somebody is done", () => {
    const plays = handPlays(
      handState(),
      { outcome: "ball" },
      { outcome: "foul" },
      { outcome: "called_strike" },
      { outcome: "foul" },
      { result: "strikeout" },
    );
    expect(plays.map(({ after }) => [after.balls, after.strikes, after.outs])).toEqual([
      [1, 0, 0],
      [1, 1, 0],
      [1, 2, 0],
      [1, 2, 0],
      [0, 0, 1],
    ]);
  });

  it("move a runner who steals, and take out the one who comes in for somebody", () => {
    const on = withRunners(handState(), [true, false, false]);
    expect(handSteal(on).after.baseRunnerIds).toEqual([null, on.baseRunnerIds[0], null]);
    expect(handSteal(on, { success: false }).after).toMatchObject({
      outs: 1,
      baseLayout: [0, 0, 0],
    });
    const { after, inId, outId } = handChange(on, "pitching_change");
    expect(after.rosterPitchers[1][after.activePitcherIdx[1]]).toBe(inId);
    expect(after.substitutedOut[1]).toEqual([outId]);
    expect(handChange(on, "pinch_hitter").after.lineupOrder[0]).not.toContain(on.lineupOrder[0][0]);
  });

  it("throw to a base, where the runner is safe, out or on his way to the next one", () => {
    const on = withRunners(handState({ outs: 2 }), [true, false, false]);
    expect(handPickoff(on)).toMatchObject({ outs: 0, moves: [], endsHalf: false });
    expect(handPickoff(on, { pickoff: { result: "out" } })).toMatchObject({
      outs: 1,
      endsHalf: true,
      pickoff: {
        base: 1,
        runner: on.baseRunnerIds[0],
        receiver: on.lineupOrder[1][on.lineupPositions[1].indexOf("1B")],
      },
    });
    const { after } = handPickoff(on, { pickoff: { result: "advance", miss: "throw" } });
    expect(after.baseLayout).toEqual([0, 1, 0]);
  });
});
