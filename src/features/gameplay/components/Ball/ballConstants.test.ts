import type { BallPath } from "@blipit/engine";
import type { PickoffEvent } from "@feat/gameplay/context/playEventTypes";
import { describe, expect, it } from "vitest";

import { classicClip, sampleClassic } from "./motion";

const path: BallPath = {
  startTick: 0,
  lands: 5,
  leaves: null,
  points: [
    [0, 0, 1, 0],
    [5, 6, 0, -9],
    [10, 12, 2, -18],
    [15, 10, 1, -15],
    [20, 8, 0, -12],
  ],
};
const thrown: BallPath = {
  ...path,
  startTick: 15,
  points: [
    [0, 10, 1, -15],
    [5, -5, 1, -10],
  ],
};
const recording = {
  flight: { arrives: 0.4 },
  launch: null,
  path,
  track: null,
  steps: [],
};

describe("Classic recorded play", () => {
  it("uses measured pitch timing and contact instead of the middle of the plate", () => {
    const clip = classicClip({
      kind: "pitch",
      recorded: {
        ...recording,
        flight: { arrives: 0.45, release: [-1, 2, -17], crossing: [0, 1, 0] },
        launch: { origin: [1, 1, -1], after: -0.05 },
        steps: [{ n: 1, pitchNo: 2, type: "ballOver", how: "bounce", tick: 20 }],
      },
    })!;
    expect(clip.from).toBe(-20);
    expect(sampleClassic(clip, 0.25)).toEqual({ tick: null, ball: [0, 1.5, -9] });
    expect(sampleClassic(clip, 0.5).ball).toEqual([0, 1, 0]);
    expect(sampleClassic(clip, 0.625).ball).toEqual([6, 0, -9]);
    expect(sampleClassic(clip, 0.75).ball).toEqual([12, 2, -18]);
    expect(sampleClassic(clip, 0.875).ball).toEqual([10, 1, -15]);
  });

  it("cuts off the free path at the glove and carries the ball with the fielder until release", () => {
    const clip = classicClip({
      kind: "pitch",
      recorded: {
        ...recording,
        track: {
          who: ["r"],
          from: 0,
          every: 5,
          rows: [
            [0, 0, 0, 0, 0],
            [0, 0, 0, 0, 0],
            [0, 0, 1200, 200, -1800],
            [0, 0, 900, 100, -1400],
          ],
        },
        steps: [
          {
            n: 1,
            pitchNo: 2,
            type: "fielded",
            tick: 11,
            touchTick: 10,
            by: "r",
            effort: "routine",
            inAir: false,
          },
          { n: 2, pitchNo: 2, type: "threw", tick: 15, by: "r", to: 1, path: thrown },
          { n: 3, pitchNo: 2, type: "fielded", tick: 20, by: "b", effort: "routine", inAir: false },
        ],
      },
    })!;
    expect(sampleClassic(clip, 0.625).ball).toEqual([10.5, 1.5, -16]);
    expect(sampleClassic(clip, 0.875).ball).toEqual([2.5, 1, -12.5]);
  });

  it("skips the delivery after a mid-play restore and reads the steal in centimetres", () => {
    const clip = classicClip({
      kind: "steal",
      recorded: {
        ...recording,
        path: null,
        flight: { arrives: 0.4, release: [-1, 2, -17], crossing: [0, 1, 0] },
        track: {
          who: [],
          from: 35,
          every: 5,
          rows: [
            [-200, 100, -2000],
            [0, 100, -2600],
          ],
        },
      },
    })!;
    expect(sampleClassic(clip, 0.5)).toEqual({ tick: 37.5, ball: [-1, 1, -23] });
  });

  it("follows a glove deflection instead of the original carom", () => {
    const clip = classicClip({
      kind: "pitch",
      recorded: {
        ...recording,
        steps: [
          {
            n: 1,
            pitchNo: 4,
            type: "misplayed",
            by: "f",
            effort: "running",
            how: "drop",
            tick: 15,
            deflection: thrown,
          },
          { n: 2, pitchNo: 4, type: "fielded", by: "f", effort: "routine", tick: 20, inAir: false },
        ],
      },
    })!;
    expect(sampleClassic(clip, 0.875).ball).toEqual([2.5, 1, -12.5]);
  });

  it("ignores empty throws and single-frame tracks with no measured delivery", () => {
    expect(
      classicClip({
        kind: "pickoff",
        pickoff: { path, catchTick: 0, returnTick: 0, tagTick: null },
      }),
    ).toBeUndefined();
    const track = { who: [], every: 5, from: 0, rows: [[0, 0, 0]] };
    expect(classicClip({ kind: "pitch", recorded: { ...recording, track } })).toBeUndefined();
  });

  it("starts a loose pickoff at the catch tick and stops showing it after recovery", () => {
    const clip = classicClip({
      kind: "pickoff",
      pickoff: {
        path: { ...path, startTick: 5 },
        loose: thrown,
        catchTick: 15,
        tagTick: null,
        returnTick: 10,
        recoveryTick: 19,
        advanceTick: 25,
      },
    })!;
    expect(sampleClassic(clip, 0).ball).toBeUndefined();
    expect(sampleClassic(clip, 0.4).ball).toEqual([6, 0, -9]);
    expect(sampleClassic(clip, 0.7).ball).toEqual([2.5, 1, -12.5]);
    expect(sampleClassic(clip, 0.8).ball).toBeUndefined();
  });

  it("never fakes a pitch, a batted endpoint or old-save position", () => {
    expect(
      classicClip({ kind: "pickoff", pickoff: { catchTick: 30, returnTick: 35, tagTick: null } }),
    ).toBeUndefined();
    expect(classicClip({ kind: "pitch" })).toBeUndefined();
    expect(classicClip({ kind: "pitch", recorded: recording })).toBeUndefined();
    expect(
      classicClip({ kind: "pitch", outcome: "intentional_walk", recorded: recording }),
    ).toBeUndefined();
    expect(classicClip({ kind: "session" })).toBeUndefined();
  });

  it.each([
    {
      miss: "throw" as const,
      // Past the first baseman's glove at tick 20, and on along the fence until the 60th.
      path: {
        ...path,
        points: [
          [0, 0, 2, -16],
          [20, 19, 1, -19],
          [40, 26, 0, -22],
          [60, 30, 0, -25],
        ],
      },
      advanceTick: 75,
      ball: [26, 0, -22],
    },
    {
      miss: "drop" as const,
      path: {
        ...path,
        points: [
          [0, 0, 2, -16],
          [20, 19, 1, -19],
        ],
      },
      loose: {
        ...path,
        startTick: 20,
        points: [
          [0, 19, 1, -19],
          [20, 21, 0, -17],
          [40, 22, 0, -16],
        ],
      },
      advanceTick: undefined,
      ball: [21, 0, -17],
    },
  ] satisfies (Partial<PickoffEvent["pickoff"]> & { ball: number[] })[])(
    "keeps the loose path past the bag after a bad $miss",
    ({ ball, ...race }) => {
      const pickoff = { ...race, catchTick: 20, returnTick: 24, tagTick: null, recoveryTick: 60 };
      const clip = classicClip({ kind: "pickoff", pickoff })!;
      expect(clip.end).toBe(race.advanceTick ?? 60);
      expect(sampleClassic(clip, 40 / clip.end).ball).toEqual(ball);
    },
  );
});
