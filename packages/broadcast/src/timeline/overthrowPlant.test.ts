import { BAG_HALF, bagInset, BASES } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { Director } from "../director/Director";
import { TICKS } from "./recordedBall";

const stride = (actor: ActorTrack, time: number, bag: 1 | 2 | 3 = 3) => {
  const { root, pose, scale } = sampleActor(actor, time);
  const joints = jointsOf(pose);
  const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
  const soles = (["l", "r"] as const).map((side) => toWorld(root, scale, solePoint(feet, side)));
  const [x, z] = BASES[bag - 1];
  const [hx, , hz] = toWorld(root, scale, pose.pelvis);
  const planted = soles.filter(
    ([sx, , sz]) => Math.abs(sx - x - bagInset(bag)) + Math.abs(sz - z) < BAG_HALF * Math.SQRT2,
  );
  return { hips: [hx, hz] as const, planted, soles, speed: root.speed };
};

// Measure the solved cleat, not the pelvis crossing the corner of first.
const checkFirst = (actor: ActorTrack, at: number) => {
  const foot = stride(actor, at, 1).planted;
  expect(foot).toHaveLength(1);
  expect(foot[0][1]).toBeCloseTo(0.064, 3);
  let prev = stride(actor, at - 0.2, 1);
  for (let i = -9; i <= 10; i++) {
    const step = stride(actor, at + i / TICKS, 1);
    const speed = Math.hypot(step.hips[0] - prev.hips[0], step.hips[1] - prev.hips[1]) * TICKS;
    expect(speed).toBeGreaterThan(5);
    expect(speed).toBeLessThan(11.5);
    expect(step.hips[1]).toBeLessThan(prev.hips[1]);
    if (i < 0) {
      for (const [, y] of step.planted) expect(y).toBeGreaterThan(0.064);
    } else if (i <= 2) {
      expect(step.planted).toHaveLength(1);
      const delta = step.planted[0].map((v, j) => v - foot[0][j]);
      expect(Math.hypot(...delta)).toBeLessThan(0.01);
    }
    prev = step;
  }
};

// A throw past first lets the batter round first and the runner on second advance.
it("touches all three bags on the recorded overthrow steps", async () => {
  const game = startEngineGame(5, {}, await loadGameEngine());
  for (let i = 0; i < 186; i++) game.pitch();
  const event = game.events().at(-1);
  if (event?.kind !== "pitch" || !event.recorded?.track)
    throw Error("Expected an in-play overthrow");
  expect(event.seq).toBe(194);
  expect(event).toMatchObject({ result: "reached_on_error", runs: 0, outs: 0 });
  expect(event.after.baseRunnerIds).toEqual([null, event.batterId, event.before.baseRunnerIds[1]]);
  expect(event.recorded.steps).toContainEqual(
    expect.objectContaining({ type: "misplayed", how: "throw", tick: 154 }),
  );
  const director = new Director("realistic");
  director.enqueue([event]);
  const script = director.frame()!.script;

  const runner = script.actors.find((a) => a.role === "runner_2")!;
  const touch = event.recorded.steps.find(
    (s) => s.type === "touched" && s.runner === runner.playerId && s.bag === 3,
  );
  if (touch?.type !== "touched") throw Error("Expected a touch at third");
  expect(touch.tick).toBe(347);
  const at = contactOf(script) + touch.tick / TICKS;
  expect(script.revealAt - contactOf(script)).toBeCloseTo(8.418995, 5);
  const start = runner.segments.find((s) => s.motion === "run")!.t0;
  expect(start - contactOf(script)).toBeCloseTo(3.865581, 5);
  const { planted } = stride(runner, at);
  expect(planted).toHaveLength(1);
  expect(planted[0][1]).toBeCloseTo(0.064, 3);
  let prev = stride(runner, at - 1);
  for (let i = -TICKS + 1; i <= TICKS; i++) {
    const time = at + i / TICKS;
    const current = stride(runner, time);
    const speed =
      Math.hypot(current.hips[0] - prev.hips[0], current.hips[1] - prev.hips[1]) * TICKS;
    expect(speed).toBeLessThan(11.5);
    expect((current.speed - stride(runner, time + 0.2).speed) / 0.2).toBeLessThanOrEqual(11);
    if (i < 0) {
      for (const [, height] of current.planted) expect(height).toBeGreaterThan(0.064);
    } else {
      expect(current.planted).toHaveLength(1);
      expect(Math.hypot(...current.planted[0].map((v, j) => v - planted[0][j]))).toBeLessThan(
        0.005,
      );
    }
    if (i >= -9) {
      current.soles.forEach((foot, index) => {
        const step = foot.map((v, j) => v - prev.soles[index][j]);
        expect(Math.hypot(...step) * TICKS).toBeLessThan(17);
      });
    }
    prev = current;
  }

  const batter = script.actors.find((a) => a.playerId === event.batterId)!;
  const touches = event.recorded.steps.flatMap((s) =>
    s.type === "touched" && s.runner === batter.playerId ? [[s.bag, s.tick]] : [],
  );
  expect(touches).toEqual([
    [1, 207],
    [2, 372],
  ]);
  const zero = contactOf(script);
  const second = stride(batter, zero + touches[1][1] / TICKS, 2).planted;
  expect(second).toHaveLength(1);
  expect(second[0][1]).toBeCloseTo(0.064, 3);
  checkFirst(batter, zero + touches[0][1] / TICKS);

  // Keep the very same curve and checkpoints. Without the missed throw
  // the batter should follow the original schedule through the whole bend.
  const control = new Director("realistic");
  control.enqueue([
    {
      ...event,
      recorded: {
        ...event.recorded,
        steps: event.recorded.steps.filter((s) => s.type !== "misplayed"),
      },
    },
  ]);
  const other = control.frame()!.script;
  const baseline = other.actors.find((a) => a.playerId === event.batterId)!;
  expect(other.revealAt).toBe(script.revealAt);
  expect(batter.path).toHaveLength(baseline.path.length);
  for (const [i, key] of batter.path.entries()) {
    const original = baseline.path[i];
    expect(key.at).toEqual(original.at);
    expect(key.yaw).toBe(original.yaw);
    if (original.t <= zero + 154 / TICKS || original.t >= zero + 372 / TICKS - 1)
      expect(key.t).toBe(original.t);
    if (i > 0) {
      const previous = batter.path[i - 1];
      const elapsed = key.t - previous.t;
      const duration = original.t - baseline.path[i - 1].t;
      expect(Math.abs(elapsed - duration)).toBeLessThanOrEqual(duration * 0.1);
    }
  }
});
