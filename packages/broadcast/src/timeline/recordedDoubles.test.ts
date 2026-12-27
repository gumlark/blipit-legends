import { BALL_RADIUS, distance, SECOND } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import {
  handPoint,
  sampleActor,
  sampleBall,
  sampleRoot,
  toWorld,
} from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startNewEngineGame } from "@test/helpers/newEngine";

import { isSlide, slidesWith, turnFor } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";

const double = async (seed: number, pitch: number) => {
  const game = startNewEngineGame(seed, {}, await loadGameEngine());
  for (let i = 0; i < pitch && game.session().running.game.now.pitchNo < pitch; i++) game.pitch();
  const event = game.events().findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || event.result !== "double" || !event.recorded?.track)
    throw new Error(`Expected a recorded double in game ${seed} on pitch ${pitch}`);
  const { steps, track } = event.recorded;
  const safe = steps.find(
    (s) => s.type === "touched" && s.bag === 2 && s.runner === event.batterId,
  );
  const caught = steps.findLast((s) => s.type === "fielded");
  if (safe?.type !== "touched" || caught?.type !== "fielded") throw new Error("Missing base race");
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const contact = script.ball.find((s) => s.kind === "flight")!.t1;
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

it("a loose relay skips away from second without a tag or possession until recovered", async () => {
  // The same close race, but the shortstop fails to squeeze the throw.
  const { event, caught, contact, heldAt } = await double(2, 129);
  const recorded = event.recorded!;
  const { by, tick, effort } = caught;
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
          { type: "fielded", by, tick: tick + 60, inAir: false, effort },
        ],
      },
    },
    { stage: null, pacing: "realistic" },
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
  const { event, caught, heldAt } = await double(2, 129);
  const recorded = event.recorded!;
  const { by, tick, effort } = caught;
  const script = buildPlayScript(
    {
      ...event,
      recorded: {
        ...recorded,
        steps: recorded.steps.map((step) =>
          step === caught
            ? { type: "misplayed", by, how: "drop", effort, tick, untouched: true }
            : step,
        ),
      },
    },
    { stage: null, pacing: "realistic" },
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

const moment = (segment: ActorSegment, marker: "catch" | "touch") =>
  segment.t0 - segment.offset + getMotionInfo(segment.motion).markers[marker]!;

it("pulls up on second when the cutoff takes the ball far away", async () => {
  const { script, runner, receiver, track, contact, safeAt, heldAt } = await double(1, 234);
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

it("a real turn is bounded by both the recorded advance and the return throw", () => {
  expect(turnFor({ arrive: 8, turnLimit: 6.5 })).toBe(6.5);
  expect(turnFor({ arrive: 8, turnLimit: 6.5, ballAt: 9 })).toBe(0);
  expect(turnFor({ arrive: 8, turnLimit: 0.01 })).toBe(0);
});

it("sweeps late with the ball in the glove as the slide beats the throw", async () => {
  const { script, runner, receiver, safeAt, heldAt } = await double(2, 129);
  const slide = runner.segments.find((s) => isSlide(s.motion))!;
  const tag = receiver.segments.find((s) => s.motion === "field_tag")!;
  const swipe = moment(tag, "touch");
  expect(heldAt - safeAt).toBeCloseTo(0.2);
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
