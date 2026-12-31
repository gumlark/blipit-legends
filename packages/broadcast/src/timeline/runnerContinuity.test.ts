import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { runBases } from "./baserunning";
import { TICKS } from "./recordedBall";
import { speeds } from "./runnerContinuity.testHelper";
import { ScriptDraft } from "./scriptDraft";

it("keeps the last stride into a headfirst slide at fractional script times", () => {
  // A shortened recording of 32/298. Adding the duration to the start
  // can put the final run key just past takeoff through roundoff.
  const draft = new ScriptDraft(makeMatchupState());
  const runner = draft.add({
    role: "runner_1",
    team: 0,
    playerId: "A1",
    side: "R",
    at: [17, -21.8],
    yaw: -1,
    idle: "runner_lead",
    equipment: { glove: "none", head: "helmet" },
  });
  const zero = 7.34;
  runBases(draft, "runner_1", {
    from: 0,
    to: 2,
    finish: "slide",
    start: zero + 0.7,
    arrive: zero + 447 / TICKS,
    recordedSlide: {
      zero,
      track: {
        runner: "A1",
        bag: 3,
        kind: "head",
        start: 433,
        way: 1,
        points: [
          [433, -1745, -2133],
          [446, -1884, -1986],
          [447, -1885, -1985],
        ],
      },
    },
  });
  const dive = runner.track.segments.find((s) => s.motion === "slide_head")!.t0;
  expect(Math.min(...speeds(runner.track, dive - 0.2, dive + 0.1, 0.05))).toBeGreaterThan(5);
});
