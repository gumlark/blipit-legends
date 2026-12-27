import { afterAll, expect, it, vi } from "vitest";

import { ballPoint, jointsOf, sampleMotion } from "../../motion";
import { distance } from "../../motion/testProbe";
import { sampleActor, toWorld } from "../../timeline/sampling";
import type { ActorTrack } from "../../timeline/types";
import { BodyCheck, loadParts } from "./bodyCheck.testHelper";

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the sliding fielder on the grass through a high touch, bobble and rise", async () => {
  const body = new BodyCheck(await loadParts());
  // Seed 37, pitch 4, in a level, forward-facing reference frame.
  const track: ActorTrack = {
    role: "SS",
    team: 0,
    playerId: null,
    physique: { height: 1, power: 0.08, heavy: 0, lean: 0.24 },
    throws: "R",
    equipment: { head: "cap", glove: "field" },
    visible: [0, 3.44],
    path: [
      { t: 0, at: [0, 34], yaw: 0 },
      { t: 1, at: [0, 41], yaw: 0 },
      { t: 3.44, at: [0, 41], yaw: 0 },
    ],
    segments: [
      { t0: 0, t1: 1, motion: "run", offset: 0, params: { side: "R" } },
      { t0: 1, t1: 3.44, motion: "field_slide", offset: 0, params: { side: "R" } },
    ],
    reaches: [
      { t: 1.62, hand: "glove", target: [0.482, 1.17, 44.132], ease: 0.25 },
      { t: 1.8, hand: "glove", target: [0.476, 0.038, 44.331], ease: 0.14 },
    ],
  };
  for (const { t, target } of track.reaches) {
    const { pose, root, scale } = sampleActor(track, t);
    const pocket = ballPoint({ ...pose, handL: jointsOf(pose).hand_l }, "glove");
    expect(distance(toWorld(root, scale, pocket), target!)).toBeLessThan(0.01);
  }
  for (let frame = 0; frame <= 146; frame++) {
    const t = frame / 60;
    const { pose } = sampleActor(track, 1 + t);
    const { pants, left, right } = body.ground(pose, track.physique);
    const low = Math.min(pants, left, right);
    expect(low, `penetration at ${t}`).toBeGreaterThan(-0.025);
    // Airborne only between push-off and landing on the seat and heel.
    if (t <= 0.16 || t >= 0.34) expect(low, `hover at ${t}`).toBeLessThan(0.015);
    if (t >= 0.34 && t <= 0.9) expect(pants, `hip at ${t}`).toBeLessThan(0.015);
    if (t >= 1.25 && t <= 2.2) expect(right, `plant at ${t}`).toBeLessThan(0.01);
  }
});

it("rises directly into a low pickup when a bobble stays beside the skid", async () => {
  const body = new BodyCheck(await loadParts());
  // Seed 37 pitch 4. The fielder turns in place to reach the loose ball.
  const params = { side: "R" } as const;
  const [x, , z] = sampleMotion("field_slide", 2.1, params).pelvis;
  const at = [x, 40 + z] as const;
  const target = [x + 0.81, 0.037, at[1] - 0.83] as const;
  const track: ActorTrack = {
    role: "SS",
    team: 0,
    playerId: null,
    physique: { height: 1, power: 0.08, heavy: 0, lean: 0.24 },
    throws: "R",
    equipment: { head: "cap", glove: "field" },
    visible: [0, 3.15],
    path: [
      { t: 0, at: [0, 40], yaw: 0 },
      { t: 2.1, at: [0, 40], yaw: 0 },
      { t: 2.1, at, yaw: 0 },
      { t: 2.6, at, yaw: Math.atan2(0.81, -0.83) },
    ],
    segments: [
      { t0: 0, t1: 2.1, motion: "field_slide", offset: 0, params },
      { t0: 2.1, t1: 3.15, motion: "field_ground", offset: 0, params },
    ],
    reaches: [{ t: 2.6, hand: "glove", target, ease: 0.25 }],
  };
  for (let i = 130; i <= 310; i++) {
    const { pose } = sampleActor(track, i / 100);
    const { pants, left, right } = body.ground(pose, track.physique);
    const low = Math.min(pants, left, right);
    expect(low, `penetration at ${i / 100}`).toBeGreaterThan(-0.025);
    expect(low, `hover at ${i / 100}`).toBeLessThan(0.015);
    if (i <= 260) expect(jointsOf(pose).pelvis[1]).toBeLessThan(0.65);
  }
  const { pose, root, scale } = sampleActor(track, 2.6);
  const pocket = ballPoint({ ...pose, handL: jointsOf(pose).hand_l }, "glove");
  expect(distance(toWorld(root, scale, pocket), target)).toBeLessThan(0.01);
  expect(jointsOf(sampleActor(track, 3.1).pose).pelvis[1]).toBeGreaterThan(0.8);
});
