import { groundHeight } from "@blipit/scene3d/field/ground";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { afterEach, expect, it, vi } from "vitest";

import { buildPlayScript } from "./buildScript";
import { pitchAt, playback } from "./recordedDoubles.testHelper";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("supports the leather on landing after catching the ball above the dirt", async () => {
  const check = new BodyCheck(await loadParts("near"));
  for (const [seed, pitch] of [
    [8, 221],
    [15, 25],
    [9, 112],
  ]) {
    const event = await pitchAt(seed, pitch);
    const script = buildPlayScript(event, playback());
    const pass = event.recorded!.steps.find((s) => s.type === "threw")!;
    const actor = script.actors.find((a) => a.playerId === pass.by)!;
    const touch = script.ball.find(
      (b) => b.kind === "held" && b.hand === "glove" && b.by === actor.role,
    )!.t0;
    expect(actor.equipment.glove).toBe("field");
    expect(actor.throws).toBe("R");
    const glove = check.shape("glove", actor.physique, false);
    let min = Infinity;
    for (let i = 0; i <= 132; i++) {
      const { pose, root, scale, onBall } = sampleActor(actor, touch + i / 240);
      check.body(pose, actor.physique, { throws: actor.throws, onBall, glove: "field" });
      for (const vertex of check.skin(glove)) {
        const [x, y, z] = toWorld(root, scale, [vertex.x, vertex.y, vertex.z]);
        min = Math.min(min, y - groundHeight(x, z));
      }
    }
    expect(min, `${seed}/${pitch} metres above ground`).toBeGreaterThanOrEqual(0);
  }
});
