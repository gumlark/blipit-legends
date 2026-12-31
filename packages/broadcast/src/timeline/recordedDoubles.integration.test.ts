import { BALL_RADIUS, distance, SECOND } from "@blipit/scene3d/field/geometry";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import {
  handPoint,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { isSlide, slidesWith } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";
import { moment, pitchAt, playback } from "./recordedDoubles.testHelper";

const double = async (seed: number, pitch: number) => {
  const event = await pitchAt(seed, pitch);
  if (event.result !== "double" || !event.recorded?.track)
    throw new Error(`Expected a recorded double in game ${seed} on pitch ${pitch}`);
  const { steps, track } = event.recorded;
  const safe = steps.find(
    (s) => s.type === "touched" && s.bag === 2 && s.runner === event.batterId,
  );
  const caught = steps.findLast((s) => s.type === "fielded");
  if (safe?.type !== "touched" || caught?.type !== "fielded") throw new Error("Missing base race");
  const script = buildPlayScript(event, playback());
  const contact = contactOf(script);
  const runner = script.actors.find((a) => a.role === "batter")!;
  const receiver = script.actors.find((a) => a.playerId === caught.by)!;
  return {
    event,
    caught,
    script,
    runner,
    receiver,
    track,
    contact,
    safeAt: contact + safe.tick / TICKS,
    heldAt: contact + caught.tick / TICKS,
  };
};

it("shows a missed bag on the first pass and delays the call until the hand returns", async () => {
  const { event, track, contact } = await double(66, 36);
  const slide = track.slides!.find((s) => s.runner === event.batterId && s.bag === 2)!;
  const first = Math.ceil(slide.contact!);
  // Miss the side of second by a hand's breadth, then reach back from beyond the bag.
  const point = (dt: number, along: number, side: number): [number, number, number] => [
    first + dt,
    Math.round(100 * (side - along) * Math.SQRT1_2),
    Math.round(100 * (SECOND[1] - (along + side) * Math.SQRT1_2)),
  ];
  const points = [
    point(-5, -0.8, 0.25),
    point(0, -0.2, 0.38),
    point(5, 0.22, 0.38),
    point(10, 0.5, 0.38),
    point(15, 0.6, 0.38),
    point(20, 0.47, 0.3),
    point(25, 0.27, 0.17),
  ];
  const recovered = first + 25;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...event.recorded!,
        track: { ...track, slides: [{ ...slide, kind: "head", contact: recovered, points }] },
      },
    },
    playback(),
  );
  const runner = script.actors.find((a) => a.role === "batter")!;
  const segment = runner.segments.find((s) => s.motion === "slide_head")!;
  const limb = slidesWith("slide_head", segment.params.side);
  for (const [tick, x, z] of points.slice(1)) {
    const { pose, root, scale } = sampleActor(runner, contact + tick / TICKS);
    const hand = toWorld(root, scale, pose[limb]);
    expect(Math.hypot(hand[0] - x / 100, hand[2] - z / 100)).toBeLessThan(0.01);
    expect(hand[1]).toBeLessThan(0.2);
  }
  expect(script.revealAt).toBeGreaterThan(contact + recovered / TICKS);
}, 45000);

it("a loose relay skips away from second without a tag or possession until recovered", async () => {
  // The same close race, but the shortstop fails to squeeze the throw.
  const { event, caught, contact, heldAt } = await double(66, 36);
  const recorded = event.recorded!;
  const { by, tick, effort, n, pitchNo } = caught;
  const [x, z] = SECOND;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...recorded,
        steps: [
          ...recorded.steps.filter((s) => s !== caught),
          {
            type: "misplayed",
            n,
            pitchNo,
            by,
            how: "drop",
            tick,
            effort,
            deflection: {
              startTick: tick,
              lands: 18,
              leaves: null,
              points: [
                [0, x, 1, z],
                [18, x + 0.4, 0, z],
                [24, x + 0.5, 0.18, z],
                [32, x + 0.6, 0, z],
                [60, x + 0.9, 0, z],
              ],
            },
          },
          { type: "fielded", n: n + 1, pitchNo, by, tick: tick + 60, inAir: false, effort },
        ],
      },
    },
    playback(),
  );
  const recovery = contact + (tick + 60) / TICKS;
  const receiver = script.actors.find((a) => a.playerId === by)!;
  expect(
    receiver.segments.some((s) => s.motion === "field_tag" || s.motion === "field_pivot"),
  ).toBe(false);
  expect(
    script.ball.some((s) => s.kind === "held" && s.t1 > heldAt && s.t0 < recovery - 1e-6),
  ).toBe(false);
  expect(
    script.ball.some(
      (s) => s.kind === "held" && s.by === receiver.role && Math.abs(s.t0 - recovery) < 1e-6,
    ),
  ).toBe(true);
  // The glove gets half shut before the ball is out, and falls open again.
  const hand = receiver.throws === "R" ? "gripL" : "gripR";
  const shut = (t: number) => {
    const empty = sampleActor({ ...receiver, ballInGlove: [] }, t).pose[hand];
    return (sampleActor(receiver, t).pose[hand] - empty) / (1 - empty);
  };
  expect(shut(heldAt)).toBeCloseTo(0);
  expect(shut(heldAt + 0.02)).toBeGreaterThan(0.2);
  expect(shut(heldAt + 0.05)).toBeLessThan(0.7);
  expect(shut(heldAt + 0.2)).toBeCloseTo(0);
  // Scrub in both directions. The sampled player track has no such rebound.
  for (const tickAfter of [18, 24, 32, 24, 18]) {
    const ball = sampleBall(script, heldAt + tickAfter / TICKS)!;
    expect(ball[1]).toBeCloseTo(tickAfter === 24 ? 0.18 : BALL_RADIUS, 5);
  }
  expect(sampleBall(script, recovery + 0.01)).toEqual(
    handPoint(receiver, recovery + 0.01, "glove"),
  );
}, 45000);

it("a throw that goes through untouched never snaps to the glove or cues a tag", async () => {
  const { event, caught, heldAt } = await double(66, 36);
  const recorded = event.recorded!;
  const { by, tick, effort, n, pitchNo } = caught;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...recorded,
        steps: recorded.steps.map((step) =>
          step === caught
            ? { type: "misplayed", n, pitchNo, by, how: "drop", effort, tick, untouched: true }
            : step,
        ),
      },
    },
    playback(),
  );
  const receiver = script.actors.find((a) => a.playerId === by)!;
  expect(
    receiver.segments.some((s) => s.motion === "field_tag" || s.motion === "field_pivot"),
  ).toBe(false);
  expect(
    script.cues.some(
      (cue) => cue.kind === "sound" && cue.sound === "glove_catch" && cue.t >= heldAt - 1e-6,
    ),
  ).toBe(false);
  expect(script.ball.some((s) => s.kind === "held" && s.t1 > heldAt)).toBe(false);
  for (const t of [heldAt + 0.01, heldAt - 0.01])
    expect(script.ball.some((s) => s.kind === "flight" && s.t0 <= t && t < s.t1)).toBe(true);
}, 45000);

it("pulls up on second when the cutoff takes the ball far away", async () => {
  const { script, runner, receiver, track, contact, safeAt, heldAt } = await double(2, 17);
  const path = wayOf(track, runner.playerId, contact).filter(({ t }) => t >= safeAt);
  expect(path.length).toBeGreaterThan(1);
  expect(path.every(({ at }) => distance(at, SECOND) < 0.02)).toBe(true);
  expect(distance(sampleRoot(receiver, heldAt).at, SECOND)).toBeGreaterThan(30);
  expect(script.actors.some((a) => a.segments.some((s) => s.motion === "field_tag"))).toBe(false);
  // Include the rest of the picture, even after the recorded samples run out.
  const gap = (t: number) => distance(sampleRoot(runner, t).at, SECOND);
  for (let t = heldAt; t <= script.duration; t += 0.04) expect(gap(t)).toBeLessThan(0.5);
  expect(gap(script.duration)).toBeLessThan(0.5);
  // Second is an 18-inch square turned 45 degrees. Check the planted cleat,
  // not just the actor's centre or its final frame.
  for (let t = heldAt; t <= script.duration; t += 0.1) {
    const { pose, root, scale } = sampleActor(runner, t);
    const planted = (["l", "r"] as const).some((side) => {
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      const [dx, dz] = [x - SECOND[0], z - SECOND[1]];
      return y < 0.11 && (Math.abs(dx) + Math.abs(dz)) / Math.SQRT2 < 0.2286;
    });
    expect(planted).toBe(true);
  }
});

it("sweeps late with the ball in the glove as the slide beats the throw", async () => {
  const { script, runner, receiver, track, contact, safeAt, heldAt } = await double(66, 36);
  const slide = runner.segments.find((s) => isSlide(s.motion))!;
  const tag = receiver.segments.find((s) => s.motion === "field_tag")!;
  const swipe = moment(tag, "touch");
  expect(heldAt - safeAt).toBeCloseTo(0.3);
  const touch = track.slides!.find((s) => s.runner === runner.playerId && s.bag === 2)!.contact!;
  expect(moment(slide, "touch")).toBeCloseTo(contact + touch / TICKS, 5);
  expect(moment(slide, "touch")).toBeLessThan(heldAt);
  expect(moment(tag, "catch")).toBeCloseTo(heldAt);
  expect(swipe).toBeGreaterThan(heldAt);
  expect(swipe).toBeLessThan(script.revealAt);
  expect(script.revealAt).toBeCloseTo(heldAt + 0.5);
  expect(script.cues.filter((c) => c.kind === "umpire")).toEqual([
    expect.objectContaining({ call: "safe", t: script.revealAt }),
  ]);
  if (!isSlide(slide.motion)) throw new Error("Expected a slide");
  const limb = slidesWith(slide.motion, slide.params.side);
  for (const t of [heldAt, swipe, script.revealAt]) {
    const { root, pose, scale } = sampleActor(runner, t);
    const hand = toWorld(root, scale, pose[limb]);
    expect(distance([hand[0], hand[2]], SECOND)).toBeLessThan(0.25);
    const ball = sampleBall(script, t)!;
    expect(ball).toEqual(handPoint(receiver, t, "glove"));
    if (t === swipe) expect(Math.hypot(...ball.map((v, i) => v - hand[i]))).toBeLessThan(0.45);
  }
});
