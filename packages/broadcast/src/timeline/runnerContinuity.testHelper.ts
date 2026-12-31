import { distance } from "@blipit/scene3d/field/geometry";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

import { TICKS } from "./recordedBall";

/**
 * Where the body is, including the travel built into the break and the slide. Those clips hand
 * off to the next root at the same instant.
 */
export const hips = (actor: ActorTrack, t: number) => {
  const { root, scale, pose } = sampleActor(actor, t);
  const [x, , z] = toWorld(root, scale, pose.pelvis);
  return [x, z] as const;
};
export const speeds = (actor: ActorTrack, from: number, to: number, dt = 1 / TICKS) => {
  const values: number[] = [];
  let last = hips(actor, from);
  for (let i = 1; from + i * dt <= to + 1e-6; i++) {
    const now = hips(actor, from + i * dt);
    values.push(distance(last, now) / dt);
    last = now;
  }
  return values;
};
