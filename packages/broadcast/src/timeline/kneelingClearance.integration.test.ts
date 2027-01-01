import { jointsOf } from "@blipit/scene3d/motion";
import { DEG, dot, length, sub } from "@blipit/scene3d/motion/vec";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, expect, it, vi } from "vitest";

import { buildPlayScript } from "./buildScript";
import { pitchAt } from "./recordedDoubles.testHelper";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the throwing arm outside the planted leg on the way past the shin and back over the thigh", async () => {
  const event = await pitchAt(8, 221);
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const actor = script.actors.find((a) => a.role === "3B")!;
  const catchAt = script.ball.find(
    (b) => b.kind === "held" && b.by === actor.role && b.hand === "glove",
  )!.t0;
  expect(actor.kneeThrows).toHaveLength(1);
  expect(actor.kneeThrows![0] - catchAt).toBeCloseTo(0.74, 3);
  const check = new BodyCheck(await loadParts("near"));
  // Replay the same follow-through with a left-handed motion as a second
  // control. This mirrors the fielder only, not the recorded ball flight.
  const mirrored = {
    ...actor,
    throws: "L" as const,
    segments: actor.segments.map((seg) => ({
      ...seg,
      params: { ...seg.params, side: "L" as const },
    })),
  };
  expect(actor.throws).toBe("R");
  for (const fielder of [actor, mirrored]) {
    // Saved play at 120 Hz. The arm crossed the pants twice, by 58 mm and 24 mm.
    for (const frame of [102, 103, 104, 105, 106, 111, 115, 117]) {
      const { pose, onBall, scale } = sampleActor(fielder, catchAt + frame / 120);
      const inside = check.look(pose, fielder.physique, {
        glove: "field",
        throws: fielder.throws,
        onBall,
      });
      expect(
        Math.max(0, ...inside.map((hit) => hit.depth * scale)),
        `${fielder.throws} at frame ${frame}`,
      ).toBeLessThan(0.006);
    }
    // Clearing the knee by flipping the elbow or reversing the palm between
    // two samples is still a broken throw. Follow the recovery as well.
    const after = (frame: number) => {
      const { pose, scale } = sampleActor(fielder, actor.kneeThrows![0] + frame / 120);
      const joints = jointsOf(pose);
      const right = fielder.throws === "R";
      return {
        elbow: right ? joints.lowerarm_r : joints.lowerarm_l,
        palm: right ? pose.palmR : pose.palmL,
        scale,
      };
    };
    let prev = after(4);
    for (let frame = 5; frame <= 55; frame++) {
      const now = after(frame);
      expect(length(sub(now.elbow, prev.elbow)) * now.scale).toBeLessThan(0.075);
      expect(dot(now.palm, prev.palm)).toBeGreaterThan(Math.cos(22 * DEG));
      prev = now;
    }
  }
});
