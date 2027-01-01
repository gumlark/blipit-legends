import { CameraRig, onAir } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { recordedOnCurrentBases } from "@test/helpers/recordedGame";

import { slidesWith } from "./baserunning";
import { buildPlayScript } from "./buildScript";
import { directContact } from "./direction";
import { TICKS } from "./recordedBall";
import { ScriptDraft } from "./scriptDraft";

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
  // At the former cue (248 ms) both shoes were still 20 cm in the air.
  expect(sound.t).toBeCloseTo(motion.t0 + 0.46, 5);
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

// A short roll lets the left fielder get rid of it even before the
// planned chase cut. In the second case the slide has already started.
it.each([2, 2.8])("holds third through the touch after a return at %s seconds", async (release) => {
  const [event] = await recordedOnCurrentBases("riverside-70");
  if (event.kind !== "pitch" || !event.recorded?.track) throw Error("Missing double");
  const slide = event.recorded.track.slides![0];
  const touch = 3.2;
  const down = touch - 0.62;
  const steps = event.recorded.steps;
  const toss = steps.find((s) => s.type === "threw");
  if (toss?.type !== "threw") throw Error("Missing return");
  const play = {
    ...event,
    recorded: {
      ...event.recorded,
      steps: [{ ...toss, tick: release * TICKS }],
      track: {
        ...event.recorded.track,
        slides: [{ ...slide, start: down * TICKS, contact: touch * TICKS }],
      },
    },
  };
  const draft = new ScriptDraft(event.before);
  draft.hit = { toward: "left", fielder: "LF" };
  draft.revealAt = 6;
  const runner = draft.add({
    role: "runner_1",
    team: event.battingTeam,
    playerId: slide.runner,
    at: [-18, -21],
    yaw: 0,
    side: "R",
    idle: "stand",
    equipment: { glove: "none", head: "helmet" },
  });
  runner.sync({ motion: "slide_hook", marker: "touch", at: touch });
  draft.add({
    role: "batter",
    team: event.battingTeam,
    playerId: event.batterId,
    at: [0, -35],
    yaw: 0,
    side: "R",
    idle: "stand",
    equipment: { glove: "none", head: "helmet" },
  });
  draft.add({
    role: "LF",
    team: event.battingTeam === 0 ? 1 : 0,
    playerId: toss.by,
    at: [-29, -33],
    yaw: 0,
    side: "R",
    idle: "stand",
    equipment: { glove: "none", head: "cap" },
  });
  draft.ball.push(
    { kind: "flight", t0: 0, t1: 1, from: [0, 1, 0], to: [-22, 0, -25], accel: [0, -9.81, 0] },
    { kind: "roll", t0: 1, t1: 1.8, from: [-22, 0, -25], to: [-29, 0, -33] },
    { kind: "held", by: "LF", hand: "throwing", t0: 1.8, t1: release },
    {
      kind: "flight",
      t0: release,
      t1: release + 0.75,
      from: [-29, 1, -33],
      to: [-19, 1, -19],
      accel: [0, -9.81, 0],
    },
  );
  directContact(draft, play, {
    contactAt: 0,
    pacing: "realistic",
    vary: cosmeticFor("early-return"),
  });
  const script = draft.finish(play, 7);
  for (const replaying of [false, true]) {
    const lens = new PerspectiveCamera(30, 390 / 844, 0.3, 900);
    const rig = new CameraRig(lens);
    const lead = script.actors.find((a) => a.role === "runner_1")!;
    for (const t of [down, 3, touch, touch + 0.29]) {
      const camera = onAir(script, t);
      expect(camera.shot.subject).toBe("runner_1");
      expect(camera.until).toBeGreaterThanOrEqual(touch + 0.3);
      rig.update({ script, time: t, replaying }, "auto", 1 / 60);
      lens.updateMatrixWorld();
      const { pose, scale, root } = sampleActor(lead, t);
      const frame = new Vector3(...toWorld(root, scale, pose.pelvis)).project(lens);
      expect(Math.max(Math.abs(frame.x), Math.abs(frame.y))).toBeLessThan(0.75);
    }
    expect(onAir(script, script.revealAt).shot.subject).toBe("batter");
  }
});
