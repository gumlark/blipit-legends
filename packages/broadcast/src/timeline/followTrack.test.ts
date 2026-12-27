import { distance } from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";
import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { follow, wayOf } from "./followTrack";
import { TICKS } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";

it("brakes at both recorded reversals before covering third for the relay", async () => {
  const game = startEngineGame(131, {}, await loadGameEngine());
  for (let i = 0; i < 190 && game.session().running.game.now.pitchNo < 190; i++) game.pitch();
  const event = game.events().findLast((e) => e.kind === "pitch");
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

it("keeps a cover in stride through a short hesitation without a reversal", () => {
  const cover = new ScriptDraft(makeMatchupState()).add({
    role: "3B",
    side: "R",
    team: 1,
    playerId: "p",
    at: [-20, -28],
    yaw: 0,
    equipment: { glove: "field", head: "cap" },
    idle: "field_ready",
  });
  const way = Array.from({ length: 31 }, (_, i) => ({
    t: i / 10,
    at: [-20, -28 + Math.min(i, 14) * 0.3 + Math.max(0, i - 16) * 0.3] as const,
  }));
  follow(cover, way, { from: 0, until: 3, spot: way[30].at, then: "field_ready" });
  for (const t of [1.4, 1.5, 1.6]) expect(cover.speedAt(t)).toBeGreaterThan(2);
});
