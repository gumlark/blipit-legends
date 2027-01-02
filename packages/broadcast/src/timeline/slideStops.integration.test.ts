import type { SlideTrack, Track } from "@blipit/engine";
import { BAG_HALF, bagInset, SECOND, THIRD } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { handPitch, handState, move, withRunners } from "../testing/handPlays.testHelper";
import { runBases } from "./baserunning";
import { runnersStepAround } from "./collide";
import { TICKS } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";
import { runAsRecorded } from "./trackRunners";

it("slides into second before taking third on a loose throw, with a shoe at both bags on time", () => {
  const before = withRunners(handState(), [true, false, false]);
  const event = handPitch({ before, outcome: "ball", moves: [move(before, 0, 2)] });
  const runner = before.baseRunnerIds[0]!;
  const draft = new ScriptDraft(before);
  const actor = draft.add({
    role: "runner_1",
    team: 0,
    playerId: runner,
    side: "R",
    at: [17, -21.8],
    yaw: -1,
    idle: "runner_lead",
    equipment: { glove: "none", head: "helmet" },
  });
  const { track } = actor;
  const zero = 7;
  // Track one continuous trip, including a sidestep between the two slides.
  const recording: Track = {
    who: [runner],
    every: 5,
    from: 0,
    rows: Array.from({ length: 86 }, (_, n) => {
      const tick = n * 5;
      const [x, z] = tick <= 180 ? [17, -21.8] : SECOND;
      const [u, v] = tick <= 180 ? SECOND : THIRD;
      const t = tick <= 180 ? tick / 180 : Math.min(1, Math.max(0, (tick - 185) / (420 - 185)));
      const offset = Math.max(0, 0.5 - Math.abs(tick - 300) / 60);
      return [
        Math.round(100 * (x + (u - x) * t + offset)),
        Math.round(100 * (z + (v - z) * t + offset)),
        0,
        120,
        80,
      ];
    }),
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
  };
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
        track: recording,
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
  // Between these same two slides the runner has to clear a fielder.
  // Keep the second-to-third displacement out of both measured shoe contacts.
  const middle = zero + 6;
  const beforeStep = actor.where(middle).at;
  runnersStepAround(draft, recording, zero);
  const afterStep = actor.where(middle).at;
  expect(afterStep[0] - beforeStep[0]).toBeCloseTo(0.5, 1);
  expect(afterStep[1] - beforeStep[1]).toBeCloseTo(0.5, 1);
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

const leadOffFirst = () => {
  const before = withRunners(handState(), [true, false, false]);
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
  return { before, draft, runner, track };
};

it("keeps the shoe on the recorded clock through an overslide and a reach back", () => {
  const { draft, runner, track } = leadOffFirst();
  const zero = 4;
  const slide: SlideTrack = {
    runner,
    bag: 2,
    way: 1,
    kind: "feet",
    start: 162,
    contact: 179.25,
    lost: 190.5,
    retouch: 202.25,
    points: [
      [179, 24, -3855],
      [180, 20, -3859],
      [190, -19, -3898],
      [191, -21, -3900],
      [196, -27, -3906],
      [202, -23, -3902],
      [203, -20, -3899],
    ],
  };
  runBases(draft, "runner_1", {
    from: 0,
    to: 1,
    start: zero,
    arrive: zero + slide.contact! / TICKS,
    finish: "slide",
    recordedSlide: { track: slide, zero },
  });
  // Scrub backwards too. At the whole tick after contact the engine has
  // already stopped the limb against the edge, unlike a free-moving sample.
  for (const [tick, x, z] of [
    [202.25, -0.2, -38.99],
    [196, -0.27, -39.06],
    [179.25, 0.2, -38.59],
    [180, 0.2, -38.59],
    [203, -0.2, -38.99],
  ]) {
    const frame = sampleActor(track, zero + tick / TICKS);
    const [sx, , sz] = toWorld(frame.root, frame.scale, frame.pose.footR);
    expect(Math.hypot(sx - x, sz - z), `shoe at tick ${tick}`).toBeLessThan(0.01);
  }
});

it("keeps the first slide when tagged diving back to the same bag", () => {
  const { before, draft, runner, track } = leadOffFirst();
  draft.add({
    role: "ump_second",
    team: null,
    playerId: null,
    side: "R",
    at: [3, -41],
    yaw: 0,
    idle: "stand",
    equipment: { glove: "none", head: "cap" },
  });
  const zero = 4;
  const tag = zero + 400 / TICKS;
  const event = handPitch({ before, outcome: "ball", moves: [move(before, 0, "out", 1)] });
  const recording: Track = {
    who: [runner],
    every: 5,
    from: 0,
    rows: Array.from({ length: 81 }, (_, i) => {
      const lead = Math.max(0, 1 - i / 36);
      // Wait on second, break for third, check and dive back.
      const away = Math.max(0, 1 - Math.abs(i - 66) / 14);
      return [
        Math.round(1700 * lead - 560 * away),
        Math.round(-3879 + 1699 * lead + 560 * away),
        0,
        120,
        80,
      ];
    }),
    slides: [
      {
        runner,
        bag: 2,
        start: 162,
        kind: "feet",
        way: 1,
        contact: 180,
        points: [[180, 20, -3859]],
      },
      {
        runner,
        bag: 2,
        start: 382,
        kind: "head",
        way: -1,
        points: [[400, -36, -3843]],
      },
    ],
  };
  runAsRecorded(
    {
      draft,
      event,
      contactAt: zero,
      vary: cosmeticFor("dive-back"),
      stage: null,
      pacing: "realistic",
    },
    {
      earliest: zero,
      caughtAt: null,
      byInfield: false,
      atBags: [],
      outs: [{ id: runner, t: tag, how: "tag", bag: null }],
      play: {
        track: recording,
        steps: [{ n: 1, pitchNo: 1, type: "touched", runner, bag: 2, tick: 180 }],
      },
    },
  );

  const slides = track.segments.filter((s) => s.motion.startsWith("slide_"));
  expect(slides.map((s) => s.motion)).toEqual(["slide_feet", "slide_head"]);
  expect(slides.some((s) => s.keepReturnArm)).toBe(false);
  expect(draft.call?.beaten).toBeCloseTo(tag, 6);
  expect(draft.cues.some((cue) => cue.kind === "sound" && cue.sound === "bat_drop")).toBe(false);
  expect(sampleActor(track, tag).hasBat).toBe(false);
  const frame = sampleActor(track, tag);
  const [x, , z] = toWorld(frame.root, frame.scale, frame.pose.handL);
  expect(Math.hypot(x + 0.36, z + 38.43)).toBeLessThan(0.01);
});
