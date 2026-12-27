import { CameraRig } from "@blipit/scene3d/renderer/cameras/CameraRig";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";

it("keeps the return throw and advancing runners in the TV picture, including portrait", async () => {
  const engine = await loadGameEngine();
  const game = startEngineGame(37, {}, engine);
  let returns = 0,
    holds = 0,
    withRunner = 0;
  for (let i = 0; i < 500 && !game.view().gameOver; i++) {
    const previous = game.events().at(-1)?.seq ?? -1;
    game.pitch();
    const event = game.events().findLast((e) => e.seq > previous && e.kind === "pitch");
    if (
      event?.kind !== "pitch" ||
      event.result !== "single" ||
      !event.recorded?.track ||
      event.outs
    )
      continue;
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement(),
    });
    const fielder = script.hit?.fielder;
    if (!fielder?.endsWith("F")) continue;
    const cast = script.shots.find((s) => s.includeRunners);
    const throwIndex = script.ball.findIndex(
      (part, i) =>
        part.kind === "held" && part.by === fielder && script.ball[i + 1]?.kind === "flight",
    );
    if (throwIndex < 0) {
      holds++;
      expect(cast).toBeUndefined();
      expect(script.shots.some((s) => s.kind === "runner" && s.t < script.duration)).toBe(true);
      continue;
    }
    const release = script.ball[throwIndex]!.t1;
    const caught = script.ball.slice(throwIndex + 1).find((part) => part.kind === "held");
    if (!caught) continue;
    expect(cast).toBeDefined();
    expect(cast!.t - release).toBeGreaterThanOrEqual(0);
    expect(cast!.t - release).toBeLessThan(0.15);
    for (const aspect of [390 / 844, 16 / 9]) {
      const camera = new PerspectiveCamera(30, aspect, 0.3, 900);
      const rig = new CameraRig(camera);
      if (aspect < 1) {
        camera.aspect = 16 / 9;
        rig.update({ script, time: cast!.t, replaying: false }, "auto", 1 / 30);
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      for (let time = cast!.t; time < caught.t0 + 0.1; time += 1 / 30) {
        rig.update({ script, time, replaying: false }, "auto", 1 / 30);
        camera.updateMatrixWorld();
        const ball = sampleBall(script, time);
        const check = (p: Vector3, who: string) => {
          const { x, y, z } = p.project(camera);
          expect(
            Math.max(Math.abs(x), Math.abs(y), Math.abs(z)),
            `pitch ${i + 1}, ${who} at ${time} on ${aspect}`,
          ).toBeLessThan(1);
        };
        if (ball) check(new Vector3(...ball), "ball");
        for (const actor of script.actors) {
          if (actor.role !== "batter" && !actor.role.startsWith("runner_")) continue;
          if (time < actor.visible[0] || time > actor.visible[1]) continue;
          if (actor.role !== "batter") withRunner++;
          const [x, z] = sampleRoot(actor, time).at;
          check(new Vector3(x, 0, z), actor.role);
          check(new Vector3(x, 2, z), actor.role);
        }
      }
    }
    returns++;
  }
  expect(returns).toBeGreaterThan(0);
  expect(holds).toBeGreaterThan(0);
  expect(withRunner).toBeGreaterThan(0);
}, 60_000);
