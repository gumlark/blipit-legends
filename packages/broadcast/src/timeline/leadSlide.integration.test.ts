import { CameraRig, onAir } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { recordedOnCurrentBases } from "@test/helpers/recordedGame";

import { slidesWith } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

it("shows the hook into third at the slide sound and then the standing double", async () => {
  const [event] = await recordedOnCurrentBases("riverside-70");
  if (event.kind !== "pitch" || event.result !== "double") throw Error("Missing Riverside double");
  const slide = event.recorded!.track!.slides![0];
  expect(slide).toMatchObject({ kind: "hook", bag: 3, runner: event.before.baseRunnerIds[0] });
  const script = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement,
  });
  const lead = script.actors.find((a) => a.playerId === slide.runner)!;
  const motion = lead.segments.find((s) => s.motion === "slide_hook")!;
  const sound = script.cues.find((c) => c.kind === "sound" && c.sound === "slide")!;
  const touch = contactOf(script) + slide.contact! / TICKS;
  expect(sound.t).toBeCloseTo(motion.t0 + 0.248, 5);
  expect(sound.t).toBeGreaterThanOrEqual(motion.t0);
  expect(sound.t).toBeLessThan(touch);
  const view = onAir(script, sound.t);
  expect(view.shot.subject).toBe(lead.role);
  expect(view.shot.t).toBeLessThanOrEqual(motion.t0);
  expect(view.until).toBeGreaterThanOrEqual(touch + 0.3);
  expect(onAir(script, script.revealAt).shot.subject).toBe("batter");
  const foot = slidesWith("slide_hook", motion.params.side);
  for (const aspect of [390 / 844, 16 / 9]) {
    for (const replaying of [false, true]) {
      const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
      const rig = new CameraRig(camera);
      for (let i = 0; i / 60 < touch + 0.3; i++) {
        const time = i / 60;
        rig.update({ script, time, replaying }, "auto", 1 / 60);
        if (time < motion.t0) continue;
        camera.updateMatrixWorld();
        const { root, pose, scale } = sampleActor(lead, time);
        for (const joint of [pose.pelvis, pose[foot]]) {
          const p = new Vector3(...toWorld(root, scale, joint)).project(camera);
          if (joint === pose.pelvis)
            expect(
              Math.max(Math.abs(p.x), Math.abs(p.y)),
              [aspect, time, replaying].join(" "),
            ).toBeLessThan(0.75);
          expect(
            Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)),
            [aspect, time, replaying].join(" "),
          ).toBeLessThan(1);
        }
      }
    }
  }
});
