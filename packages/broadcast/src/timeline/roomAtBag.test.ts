import { BASES, distance, SECOND } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";

const body = (actor: ActorTrack, t: number) => {
  const { root, pose, scale } = sampleActor(actor, t);
  const joints = jointsOf(pose);
  const onField = (key: "pelvis" | "spine_03" | "head") => {
    const [x, , z] = toWorld(root, scale, joints[key]);
    return [x, z] as const;
  };
  return { hips: onField("pelvis"), chest: onField("spine_03"), head: onField("head") };
};

const playback = () => ({ stage: null, pacing: "realistic" as const, movement: currentMovement() });

it("keeps the cover clear of a double, a late backup and runners coming back to the bags", async () => {
  const game = startEngineGame(37, {}, await loadGameEngine());
  // Sequence numbers in the public game, including the double on pitch 53.
  const checks = [
    [45, "runner_2", "P", 2],
    [48, "runner_2", "SS", 1],
    [48, "runner_3", "3B", 2],
    [52, "runner_2", "3B", 2],
    [56, "batter", "2B", 1],
    [66, "batter", "1B", 0],
  ] as const;
  for (let i = 0; i < 63; i++) game.pitch();
  for (const [seq, who, cover, base] of checks) {
    const event = game.events().find((e) => e.seq === seq);
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing pitch #" + seq);
    const { actors, duration, revealAt } = buildPlayScript(event, playback());
    const runner = actors.find((a) => a.role === who)!;
    const defender = actors.find((a) => a.role === cover)!;
    const label = "#" + seq + " at " + (base + 1) + "B";
    expect(distance(sampleActor(runner, duration).root.at, BASES[base]), label).toBeLessThan(0.5);
    // Include the closing strides and the entire hold, including idle gestures.
    const gaps: number[] = [];
    const steps: number[] = [];
    let last = body(defender, revealAt - 1.5).hips;
    for (let t = revealAt - 1.5; t <= duration; t += 1 / 60) {
      const a = body(runner, t);
      const b = body(defender, t);
      gaps.push(distance(a.chest, b.chest), distance(a.head, b.head), distance(a.hips, b.hips));
      steps.push(distance(last, b.hips));
      last = b.hips;
    }
    expect(Math.min(...gaps), label).toBeGreaterThan(0.85);
    expect(Math.max(...steps), label).toBeLessThan(0.18);
    if (seq !== 56) continue;
    expect(event.result).toBe("double");
    expect(duration - revealAt).toBeCloseTo(5);
    for (let t = revealAt; t < duration; t += 0.05) {
      const { root, pose, scale } = sampleActor(runner, t);
      const planted = (["l", "r"] as const).some((side) => {
        const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
        return (
          y < 0.11 && (Math.abs(x - SECOND[0]) + Math.abs(z - SECOND[1])) / Math.SQRT2 < 0.2286
        );
      });
      expect(planted).toBe(true);
    }
  }
});

it("lets the receiver finish the swipe before shuffling clear of the runner", async () => {
  const event = recordedGame(66, 36, await loadGameEngine()).findLast((e) => e.kind === "pitch")!;
  const { actors, revealAt, duration } = buildPlayScript(event, playback());
  const defender = actors.find((a) => a.segments.some((s) => s.motion === "field_tag"))!;
  const runner = actors.find((a) => a.role === "batter")!;
  const swipe = defender.segments.find((s) => s.motion === "field_tag")!;
  const step = defender.segments.find((s) => s.motion === "field_shuffle" && s.t0 >= swipe.t1)!;
  expect(step.t0).toBeGreaterThan(revealAt);
  expect(step.t0).toBeGreaterThanOrEqual(Math.max(...defender.reaches.map((r) => r.t + r.ease)));
  let last = body(defender, step.t0).hips;
  for (let t = step.t0; t < step.t1 + 0.2; t += 1 / 60) {
    const { hips } = body(defender, t);
    expect(distance(last, hips)).toBeLessThan(0.1);
    last = hips;
  }
  expect(distance(body(defender, duration).hips, body(runner, duration).hips)).toBeGreaterThan(1);
});
