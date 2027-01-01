import type { MotionName } from "@blipit/scene3d/motion/types";
import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { ScriptDraft } from "./scriptDraft";
import { takeOffUmpiresMask } from "./umpireMask";

const LIVE = 5;

/** When he takes it off in a play that ends at `over`, if he signals in these stretches. */
const takenAt = (signals: [MotionName, from: number, to: number][], over = 30) => {
  const draft = new ScriptDraft(makeMatchupState());
  const umpire = draft.add({
    role: "ump_plate",
    side: "R",
    team: 1,
    playerId: "u",
    at: [0, 2],
    yaw: 0,
    equipment: { glove: "none", head: "mask" },
    idle: "stand",
  });
  const { params } = umpire.track.segments[0];
  for (const [motion, t0, t1] of signals) {
    umpire.track.segments.push({ motion, t0, t1, offset: 0, params });
  }
  takeOffUmpiresMask(draft, LIVE, over);
  const taken = umpire.track.headgear?.taken;
  // His arm goes for it at that moment, or not at all.
  expect(umpire.track.reaches.map(({ t }) => t)).toEqual(taken === undefined ? [] : [taken]);
  return taken;
};

it("takes his mask off soon after the ball is hit", () => {
  expect(takenAt([])).toBeCloseTo(LIVE + 0.75);
});

it("waits for the end of a signal, and doesn't begin right before one", () => {
  const taken = takenAt([
    ["umpire_foul", 5.5, 6.5],
    // Too short a gap to take it off in.
    ["umpire_safe", 7.2, 8],
  ])!;
  expect(taken).toBeGreaterThanOrEqual(8.5 - 1e-6);
  expect(taken).toBeLessThan(8.6);
});

it("takes a gap between two signals that is long enough", () => {
  const taken = takenAt([
    ["umpire_foul", 5.5, 6.5],
    ["umpire_safe", 8, 9],
  ])!;
  expect(taken).toBeGreaterThanOrEqual(7 - 1e-6);
  expect(taken).toBeLessThan(7.1);
});

it("isn't held up by standing ready", () => {
  expect(takenAt([["umpire_ready", 5, 9]])).toBeCloseTo(LIVE + 0.75);
});

it("leaves it on when he signals all the time, or when the play is over too soon", () => {
  expect(takenAt([["umpire_out", 5, 12]])).toBeUndefined();
  expect(takenAt([], 6)).toBeUndefined();
});
