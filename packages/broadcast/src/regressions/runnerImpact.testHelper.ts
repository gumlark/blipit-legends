import { ballAt } from "@blipit/engine";
import { BAG_AT } from "@blipit/engine/testing";
import { distance } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect } from "vitest";

import { buildPlayScript } from "../timeline/buildScript";
import { roleOf } from "../timeline/inPlay";

const FRAME = 1 / 60;
/** Meters the ball may go from one picture to the next: faster than any throw. */
const FARTHEST = 50 * FRAME;

type Pitch = Extract<PlayEvent, { kind: "pitch" }>;

export const checkReplay = (event: Pitch, onFirst: boolean) => {
  const steps = event.recorded!.steps;
  const struck = steps.find((s) => s.type === "struck");
  if (!struck?.path) throw Error("missing physical runner strike");
  const move = event.moves.find((m) => m.playerId === struck.runner)!;
  const i = steps.indexOf(struck);
  expect(steps.slice(0, i).findLast((s) => s.type === "threw")?.by).toBe(struck.by);
  expect(steps.slice(i + 1).find((s) => s.type === "fielded" || s.type === "out")?.type).toBe(
    "fielded",
  );
  const script = buildPlayScript(event, {
    ...{ stage: null, pacing: "realistic" },
    movement: currentMovement,
  });
  const impact = struck.path.strikes![0];
  expect(impact).toMatchObject({ kind: "runner", id: struck.runner });
  const blow = struck.path.startTick + impact.tick;
  const t = contactOf(script) + blow / 50;
  const runner = script.actors.find(({ role }) => role === roleOf(move))!;
  expect(runner.playerId).toBe(struck.runner);
  const [x, y, z] = sampleBall(script, t)!;
  const { pose, root } = sampleActor(runner, t);
  // In a slide the hips are well ahead of the spot where he went down.
  const [sin, cos] = [Math.sin(root.yaw), Math.cos(root.yaw)];
  const [right, , ahead] = pose.pelvis;
  const hips = [
    root.at[0] + right * cos + ahead * sin,
    root.at[1] - right * sin + ahead * cos,
  ] as const;
  expect(distance([x, z], hips)).toBeLessThan(0.9);
  expect(y).toBeLessThan(2);
  if (onFirst) {
    const at = ballAt(struck.path, blow);
    expect(distance([x, z], [at.x, at.z])).toBeLessThan(0.01);
    expect(Math.abs(y - at.height)).toBeLessThan(0.01);
    expect(distance(root.at, BAG_AT[1])).toBeLessThan(0.05);
  }
  for (let when = t - 0.3; when < t + 1; when += FRAME) {
    const [a, b] = [sampleBall(script, when)!, sampleBall(script, when + FRAME)!];
    expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(FARTHEST);
  }
};
