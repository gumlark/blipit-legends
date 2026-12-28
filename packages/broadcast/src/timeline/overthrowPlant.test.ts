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

const stride = (actor: ActorTrack, time: number) => {
  const { root, pose, scale } = sampleActor(actor, time);
  const joints = jointsOf(pose);
  const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
  const soles = (["l", "r"] as const).map((side) => toWorld(root, scale, solePoint(feet, side)));
  const [x, z] = BASES[2];
  const [hx, , hz] = toWorld(root, scale, pose.pelvis);
  const planted = soles.filter(
    ([sx, , sz]) => Math.abs(sx - x - bagInset(3)) + Math.abs(sz - z) < BAG_HALF * Math.SQRT2,
  );
  return { hips: [hx, hz] as const, planted, soles, speed: root.speed };
};

// A throw past first lets the runner on second advance without a slide.
it("plants the lead runner on third on the recorded overthrow touch", async () => {
  const game = startEngineGame(5, {}, await loadGameEngine());
  for (let i = 0; i < 186; i++) game.pitch();
  const event = game.events().at(-1);
  if (event?.kind !== "pitch" || !event.recorded?.track)
    throw Error("Expected an in-play overthrow");
  expect(event.seq).toBe(194);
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
});
