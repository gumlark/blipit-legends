import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { ballPoint } from "@blipit/scene3d/motion/reach";
import {
  axisAngle,
  clamp,
  cross,
  DEG,
  dot,
  length,
  normalize,
  reject,
  rotate,
  sub,
} from "@blipit/scene3d/motion/vec";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

const angle = (a: Vec3, b: Vec3) => Math.acos(clamp(dot(a, b), -1, 1)) / DEG;

it.each([
  [8, 221],
  [15, 25],
  [9, 112],
  [4, 215],
  [26, 56],
])("keeps the wrist in line through a diving catch and landing %i/%i", async (seed, pitch) => {
  const event = await pitchAt(seed, pitch);
  const script = buildPlayScript(event, playback());
  const pass = event.recorded!.steps.find((s) => s.type === "threw")!;
  const actor = script.actors.find((p) => p.playerId === pass.by)!;
  expect(actor.throws).toBe("R");
  const touch = script.ball.find(
    (b) => b.kind === "held" && b.hand === "glove" && b.by === actor.role,
  )!.t0;
  expect(actor.segments.findLast((s) => s.t0 <= touch)?.motion).toBe("field_dive");
  const ball = sampleBall(script, touch)!;
  const from = normalize(sub(sampleBall(script, touch - 0.03)!, ball));
  const frames = Array.from({ length: 193 }, (_, i) => {
    const { pose, root, scale } = sampleActor(actor, touch + (i - 96) / 240);
    const j = jointsOf(pose);
    const f = normalize(sub(j.hand_l, j.lowerarm_l));
    // Undo wrist flexion to measure the forearm's turn from thumb up in the elbow plane.
    const neutral = normalize(reject(sub(j.upperarm_l, j.lowerarm_l), f));
    const fingers = pose.handDirL;
    const bend = angle(fingers, f);
    const palm = rotate(axisAngle(normalize(cross(fingers, f)), bend * DEG), pose.palmL);
    const roll = angle(neutral, cross(palm, f));
    const sideways = Math.asin(clamp(Math.abs(dot(f, cross(fingers, pose.palmL))), 0, 1)) / DEG;
    const world = axisAngle([0, 1, 0], root.yaw);
    return {
      bend,
      sideways,
      roll,
      elbow: toWorld(root, scale, j.lowerarm_l),
      palm: rotate(world, pose.palmL),
      fingers: rotate(world, fingers),
      pocket: toWorld(root, scale, ballPoint({ ...pose, handL: j.hand_l }, "glove")),
    };
  });
  expect(length(sub(frames[96].pocket, ball))).toBeLessThan(0.001);
  expect(angle(frames[96].palm, from)).toBeLessThan(20);
  expect(Math.max(...frames.map((f) => f.bend))).toBeLessThan(65);
  expect(Math.max(...frames.map((f) => f.roll))).toBeLessThan(95);
  expect(Math.max(...frames.map((f) => f.sideways))).toBeLessThan(30);
  for (const [i, now] of frames.slice(1).entries()) {
    const last = frames[i];
    expect(length(sub(last.elbow, now.elbow))).toBeLessThan(0.06);
    expect(angle(last.palm, now.palm)).toBeLessThan(10);
    expect(angle(last.fingers, now.fingers)).toBeLessThan(10);
  }
});
