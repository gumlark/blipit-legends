import { distance } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";

it("brakes at both recorded reversals before covering third for the relay", async () => {
  const event = (await recordedGame(131, 190)).findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing 131/190 relay");
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement(),
  });
  const zero = script.ball.find((s) => s.kind === "flight")!.t1;
  const cover = script.actors.find((a) => a.role === "3B")!;
  const way = wayOf(event.recorded.track, cover.playerId, zero);
  const hips = (t: number) => {
    const { root, scale, pose } = sampleActor(cover, t);
    const [x, , z] = toWorld(root, scale, pose.pelvis);
    return [x, z] as const;
  };
  // The engine records a brief plant on each change of direction.
  // Cruise speed through either turn whipped the hips around in one stride.
  for (const i of [9, 40]) {
    const { at, t } = way[i];
    const before = way[i - 5].at;
    const after = way[i + 5].at;
    expect(distance(before, after)).toBeLessThan(
      Math.max(distance(before, at), distance(after, at)),
    );
    expect(distance(at, way[i - 1].at)).toBeLessThan(0.07);
    expect(distance(hips(t), at)).toBeLessThan(0.3);
    expect(distance(hips(t + 0.08), hips(t - 0.08)) / 0.16).toBeLessThan(1.5);
  }
  const speed = (t: number) => distance(hips(t), hips(t + 0.02)) / 0.02;
  for (let i = 0; i <= 235; i++) {
    const t = zero + 0.3 + i / 50;
    expect(speed(t) - speed(t - 0.08)).toBeLessThan(3);
  }
  const catchStep = event.recorded.steps.find(
    (s) => s.type === "fielded" && s.by === cover.playerId,
  );
  if (catchStep?.type !== "fielded") throw Error("Missing throw to third");
  const tag = cover.segments.find((s) => s.motion === "field_tag")!;
  expect(tag.t0 - tag.offset + getMotionInfo(tag.motion).markers.catch!).toBeCloseTo(
    zero + catchStep.tick / TICKS,
    6,
  );
}, 45000);
