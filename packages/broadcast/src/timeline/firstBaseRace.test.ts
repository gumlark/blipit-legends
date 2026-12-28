import { BAG_HALF, bagInset, distance, FIRST } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { handPoint, sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { expect, it, vi } from "vitest";

import * as fixtures from "@test/helpers/engine";
import { playThroughPitch } from "@test/helpers/recordedGame";

import { Director } from "../director/Director";
import { TICKS } from "./recordedBall";

// Use the exact generated clubs, lineups and rotation from the league review.
// The schedule returns just the engine setup. Capture its app inputs before
// conversion to play the same game with pitch recording and the live physics.
const scheduledGame = async (seed: number) => {
  const engine = await loadGameEngine();
  const start = vi.spyOn(fixtures, "startEngineGame");
  try {
    majorsSchedule()(seed - 1);
    const [number, setup] = start.mock.calls[0];
    return fixtures.startEngineGame(number, setup, engine);
  } finally {
    start.mockRestore();
  }
};

const stride = (actor: ActorTrack, time: number) => {
  const { root, pose, scale } = sampleActor(actor, time);
  const joints = jointsOf(pose);
  const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
  const [x, , z] = toWorld(root, scale, pose.pelvis);
  const soles = (["l", "r"] as const).map((side) => toWorld(root, scale, solePoint(feet, side)));
  const planted = soles.find(
    ([sx, sy, sz]) =>
      Math.abs(sy - 0.064) < 0.01 &&
      (Math.abs(sx - FIRST[0] - bagInset(1)) + Math.abs(sz - FIRST[1])) / Math.SQRT2 < BAG_HALF,
  );
  return { hips: [x, z] as const, planted };
};

// Bottom 1 and top 9 of game 28006, then top 2 of game 28018.
// The second play has only 1.404 ms between foot and ball in the engine.
it.each([
  [28006, 31, 205, 206],
  [28006, 234, 209, 209],
  [28018, 31, 217, 218],
] as const)(
  "shows the relay and the batter beating it to first in game %i, pitch %i",
  async (seed, pitch, touch, take) => {
    const game = await scheduledGame(seed);
    const event = playThroughPitch(game, pitch).findLast((e) => e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Expected a tracked relay");
    const { steps, track } = event.recorded;
    expect(event.result).toBe("fielders_choice");
    expect(steps).toContainEqual(
      expect.objectContaining({ type: "touched", runner: event.batterId, bag: 1, tick: touch }),
    );
    const caught = steps.find((s) => s.type === "fielded" && s.tick === take);
    if (caught?.type !== "fielded") throw Error("No throw to first");
    const director = new Director("realistic");
    director.enqueue([event]);
    const { script } = director.frame()!;
    const zero = contactOf(script);
    const batter = script.actors.find((a) => a.playerId === event.batterId)!;
    const fielder = script.actors.find((a) => a.playerId === caught.by)!;
    const call = track.calls?.find((c) => c.bag === 1 && c.runner === event.batterId);
    if (take === touch) {
      expect(call?.out).toBe(false);
      expect((call!.contactTick - call!.arrivalTick!) / TICKS).toBeCloseTo(0.001404, 5);
    }
    const arrive = zero + (call?.arrivalTick ?? touch) / TICKS;
    const held = zero + take / TICKS;
    const foot = stride(batter, arrive).planted;
    expect(foot).toBeDefined();
    expect(stride(batter, arrive - 0.05).planted).toBeUndefined();
    const plant = stride(batter, held).planted;
    expect(plant).toBeDefined();
    expect(Math.hypot(...plant!.map((v, i) => v - foot![i]))).toBeLessThan(0.01);
    const ball = sampleBall(script, held - 1e-5)!;
    const glove = handPoint(fielder, held, "glove");
    expect(Math.hypot(...ball.map((v, i) => v - glove[i]))).toBeLessThan(0.002);

    // No jump to the bag or stop at the end of the running segment.
    const legs = Array.from(
      { length: 17 },
      (_, i) => stride(batter, arrive + (i - 8) / TICKS).hips,
    );
    for (let i = 1; i < legs.length; i++) {
      const speed = distance(legs[i - 1], legs[i]) * TICKS;
      expect(speed).toBeGreaterThan(5);
      expect(speed).toBeLessThan(11.5);
      expect(legs[i][0] - legs[i][1]).toBeGreaterThan(legs[i - 1][0] - legs[i - 1][1]);
    }
    // The out at second is signalled, but the TV picture and spoken call
    // must follow the final race at first.
    const signal = script.cues.filter(
      (c) => c.kind === "umpire" && (c.call === "safe" || c.call === "out"),
    );
    expect(signal).toEqual([expect.objectContaining({ call: "safe" })]);
    expect(signal[0].t).toBeGreaterThan(held);
    expect(script.revealAt).toBeGreaterThanOrEqual(signal[0].t);
    expect(script.shots.findLast((s) => s.t <= held)?.kind).toBe("infield_action");
    expect(script.shots.findLast((s) => s.t <= signal[0].t)?.subject).toBe(fielder.role);
  },
  60000,
);
