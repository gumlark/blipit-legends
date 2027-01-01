import type { SlideTrack, Track } from "@blipit/engine";
import { distance, FIRST } from "@blipit/scene3d/field/geometry";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { handPitch, handState, withRunners } from "../testing/handPlays.testHelper";
import { TICKS } from "./recordedBall";
import { hips } from "./runnerContinuity.testHelper";
import { ScriptDraft } from "./scriptDraft";
import { runAsRecorded } from "./trackRunners";

it("keeps all three slides on the walk-off clock as the hitter runs through first", () => {
  const before = withRunners(handState({ inning: 9, atBat: 1 }), [true, true, true]);
  const event = handPitch({ before, result: "single" });
  const draft = new ScriptDraft(before);
  const who = [event.batterId, ...before.baseRunnerIds.map((id) => id!)];
  const roles = ["batter", "runner_1", "runner_2", "runner_3"] as const;
  const starts = [
    [-1, 0],
    [17, -22],
    [-2, -37],
    [-17, -17],
  ] as const;
  const actors = roles.map((role, i) =>
    draft.add({
      role,
      team: 1,
      playerId: who[i],
      side: "R",
      at: starts[i],
      yaw: 0,
      idle: i ? "runner_lead" : "stand",
      equipment: { glove: "none", head: "helmet" },
    }),
  );
  const zero = 6;
  // The three runners arrive during the same tick. The recording orders
  // slides by takeoff, not by base, lineup slot or contact.
  const arrivals = [
    [3, "feet", 205.5, -1887, -1960],
    [4, "head", 205.75, -20, -42],
    [2, "hook", 205.25, 20, -3859],
  ] as const;
  const slides: SlideTrack[] = arrivals.map(([bag, kind, contact, x, z], i) => ({
    runner: who[bag - 1],
    bag,
    kind,
    way: 1,
    start: 184 + i,
    contact,
    points: [[206, x, z]],
  }));
  const recording: Track = {
    who,
    every: 5,
    from: 0,
    rows: [[-100, 0, 1700, -2200, -200, -3700, -1700, -1700, 0, 120, 80]],
    slides,
  };
  const { wonAt } = runAsRecorded(
    {
      draft,
      event,
      contactAt: zero,
      vary: cosmeticFor("loaded"),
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
        track: recording,
        steps: ([2, 3, 4, 1] as const).map((bag, i) => ({
          n: i + 1,
          pitchNo: 1,
          type: "touched" as const,
          runner: who[bag - 1],
          bag,
          tick: 206,
        })),
      },
    },
  );
  expect(draft.wonBy).toBe("runner_3");
  expect(wonAt).toBeCloseTo(zero + 205.75 / TICKS, 8);
  for (const [bag, kind, contact, x, z] of arrivals) {
    const { track } = actors[bag - 1];
    const frame = sampleActor(track, zero + contact / TICKS);
    const limb = kind === "head" ? "handL" : kind === "hook" ? "footL" : "footR";
    const [sx, , sz] = toWorld(frame.root, frame.scale, frame.pose[limb]);
    expect(Math.hypot(sx - x / 100, sz - z / 100), roles[bag - 1]).toBeLessThan(0.01);
  }
  const batter = actors[0].track;
  const t = zero + 206 / TICKS;
  expect(distance(hips(batter, t), FIRST)).toBeLessThan(1.5);
  expect(hips(batter, t + 0.5)[0]).toBeGreaterThan(FIRST[0] + 1);
});
