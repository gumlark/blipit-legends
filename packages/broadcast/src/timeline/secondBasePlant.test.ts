import { BAG_HALF, distance, SECOND } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { Director } from "../director/Director";
import { TICKS } from "./recordedBall";

// Use the solved joints. A target can be on the bag even if the leg cannot reach it.
const frame = (actor: ActorTrack, t: number) => {
  const { root, pose, scale } = sampleActor(actor, t);
  const joints = jointsOf(pose);
  const feet = { ...pose, footL: joints.foot_l, footR: joints.foot_r };
  const [x, , z] = toWorld(root, scale, pose.pelvis);
  const soles = (["l", "r"] as const).map((side) => toWorld(root, scale, solePoint(feet, side)));
  const onBag = soles.filter(
    ([sx, , sz]) => Math.abs(sx - SECOND[0]) + Math.abs(sz - SECOND[1]) < Math.SQRT2 * BAG_HALF,
  );
  return { hips: [x, z] as const, onBag, soles };
};

const checkStop = (actor: ActorTrack, at: number) => {
  // Start at the touch as a replay can seek straight there.
  const { onBag } = frame(actor, at);
  expect(onBag).toHaveLength(1);
  expect(onBag[0][1]).toBeCloseTo(0.064, 3);
  let prev = frame(actor, at - 1);
  for (let i = 1 - TICKS; i <= TICKS; i++) {
    const current = frame(actor, at + i / TICKS);
    const speed = distance(prev.hips, current.hips) * TICKS;
    expect(speed).toBeLessThan(11.5);
    if (i < -10) expect(speed).toBeGreaterThan(1);
    if (i < 0) {
      for (const [, height] of current.onBag) expect(height).toBeGreaterThan(0.064);
    } else {
      expect(current.onBag).toHaveLength(1);
      const delta = current.onBag[0].map((v, j) => v - onBag[0][j]);
      expect(Math.hypot(...delta)).toBeLessThan(0.005);
    }
    if (i >= -9)
      current.soles.forEach((foot, index) => {
        const step = foot.map((v, j) => v - prev.soles[index][j]);
        expect(Math.hypot(...step) * TICKS).toBeLessThan(17);
      });
    prev = current;
  }
};

it.each([
  [1, 38, "batter", "double"],
  [140, 6, "batter", "double"],
  [140, 67, "batter", "double"],
  [1, 59, "runner_1", "ground_out"],
] as const)(
  "plants the standing runner on second in game %i, pitch %i",
  async (seed, pitch, role, result) => {
    const event = recordedGame(seed, pitch, await loadGameEngine()).findLast(
      (e) => e.kind === "pitch",
    );
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing recorded play");
    expect(event.result).toBe(result);
    // Change presentation only, preserving the recorded outcome and clock.
    const builds = pitch === 38 ? [160, 215, -160, -215, 0] : [0];
    for (const height of builds) {
      const play = structuredClone(event);
      const { before, battingTeam, batterId } = play;
      if (height) {
        const handedness = height < 0 ? "L" : "R";
        before.handednessByTeam[battingTeam][batterId] = handedness;
        before.playerOverrides[battingTeam][batterId] = {
          ...before.playerOverrides[battingTeam][batterId],
          handedness,
          physical: { heightCm: Math.abs(height), bulk: 0, softness: 0 },
        };
      }
      const director = new Director("realistic");
      director.enqueue([play]);
      const script = director.frame()!.script;
      const runner = script.actors.find((a) => a.role === role)!;
      if (height) {
        expect(runner.segments[0].params.side).toBe(height < 0 ? "L" : "R");
        expect(runner.physique.height).toBeCloseTo(Math.abs(height) / 183);
      }
      const touch = event.recorded.steps.find(
        (s) => s.type === "touched" && s.runner === runner.playerId && s.bag === 2,
      );
      if (touch?.type !== "touched") throw Error("Missing touch");
      expect(
        event.recorded.track.slides?.some((s) => s.runner === runner.playerId && s.bag === 2),
      ).toBeFalsy();
      checkStop(runner, contactOf(script) + touch.tick / TICKS);
    }
  },
  45000,
);
