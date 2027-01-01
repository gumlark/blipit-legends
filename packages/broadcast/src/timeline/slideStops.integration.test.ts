import { BAG_HALF, bagInset, SECOND, THIRD } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { handPitch, handState, move, withRunners } from "../testing/handPlays.testHelper";
import { ScriptDraft } from "./scriptDraft";
import { runAsRecorded } from "./trackRunners";

it("slides into second before taking third on a loose throw, with a shoe at both bags on time", () => {
  const before = withRunners(handState(), [true, false, false]);
  const event = handPitch({ before, outcome: "ball", moves: [move(before, 0, 2)] });
  const runner = before.baseRunnerIds[0]!;
  const draft = new ScriptDraft(before);
  const { track } = draft.add({
    role: "runner_1",
    team: 0,
    playerId: runner,
    side: "R",
    at: [17, -21.8],
    yaw: -1,
    idle: "runner_lead",
    equipment: { glove: "none", head: "helmet" },
  });
  const zero = 7;
  runAsRecorded(
    {
      draft,
      event,
      contactAt: zero,
      vary: cosmeticFor("two-slides"),
      stage: null,
      pacing: "realistic",
    },
    {
      earliest: zero,
      caughtAt: null,
      byInfield: false,
      atBags: [],
      outs: [],
      play: {
        track: {
          who: [runner],
          every: 5,
          from: 0,
          rows: [[1700, -2180, 0, 120, 80]],
          slides: [
            {
              runner,
              bag: 2,
              way: 1,
              kind: "feet",
              start: 162,
              contact: 180,
              points: [
                [162, 183, -3696],
                [180, 20, -3859],
                [185, 17, -3862],
              ],
            },
            {
              runner,
              bag: 3,
              way: 1,
              kind: "feet",
              start: 402,
              contact: 420,
              points: [
                [402, -1724, -2123],
                [420, -1887, -1960],
                [425, -1890, -1957],
              ],
            },
          ],
        },
        steps: [
          { n: 1, pitchNo: 1, type: "touched", runner, bag: 2, tick: 180 },
          { n: 2, pitchNo: 1, type: "touched", runner, bag: 3, tick: 420 },
        ],
      },
    },
  );

  const slides = track.segments.filter((s) => s.motion === "slide_feet");
  expect(slides).toHaveLength(2);
  expect(
    track.segments.some((s) => s.motion === "run" && s.t0 >= slides[0].t1 && s.t1 <= slides[1].t0),
  ).toBe(true);
  const touch = getMotionInfo("slide_feet").markers.touch!;
  // A right-handed runner reaches feet-first with the right shoe.
  for (const [i, at, base, x, z] of [
    [0, zero + 3.6, SECOND, 0.2, -38.59],
    [1, zero + 8.4, THIRD, -18.87, -19.6],
  ] as const) {
    expect(slides[i].t0 - slides[i].offset + touch).toBeCloseTo(at, 6);
    const frame = sampleActor(track, at);
    const [sx, , sz] = toWorld(frame.root, frame.scale, frame.pose.footR);
    expect(Math.hypot(sx - x, sz - z)).toBeLessThan(0.01);
    const gap =
      (Math.abs(sx - base[0] - bagInset(i + 2)) + Math.abs(sz - base[1])) / Math.SQRT2 - BAG_HALF;
    expect(Math.abs(gap - 0.055)).toBeLessThan(0.01);
  }
});
