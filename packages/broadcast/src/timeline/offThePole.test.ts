import type { BatPhysics } from "@blipit/engine";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { AT_POLE, hitTheFoulPole } from "@test/helpers/foulPole";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

let physics: BatPhysics;
let undo = () => {};
beforeAll(async () => {
  physics = await loadGamePhysics();
}, 60000);
afterEach(() => undo());

/** A whole game in which every hard fly ball leaves the bat toward the pole, up to the first of them. */
const struck = async (spray: number) => {
  undo = hitTheFoulPole(physics, spray);
  const game = startEngineGame(37, {}, await loadGameEngine());
  for (let i = 0; i < 600; i++) {
    game.pitch();
    const event = game.events().findLast((e) => e.kind === "pitch");
    const launch = event?.kind === "pitch" && event.recorded?.path && event.recorded.launch;
    if (!launch || event.outcome !== "in_play") continue;
    if (launch.speed < 40 || launch.angle < 20) continue;
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement()!,
    });
    if (script.onPole) return { event, script };
  }
  throw Error("Nobody hit the pole");
};

describe("a ball off a foul pole", () => {
  it.each([
    ["steel", 42.76],
    ["steel", -42.76],
    ["screen", 42.56],
    ["screen", -42.56],
  ] as const)(
    "off the %s at %f degrees is a home run that lies where it fell",
    async (part, spray) => {
      const { event, script } = await struck(spray);
      expect(event.result).toBe("homerun");
      const { path } = event.recorded!;
      expect(path!.leaves!.how).toBe("fence");
      const pole = script.onPole!;
      expect(pole.part).toBe(part);
      expect(pole.speed).toBeGreaterThan(5);
      expect(pole.speed).toBeLessThan(AT_POLE.speed);
      expect(pole.t).toBeCloseTo(contactOf(script) + path!.leaves!.tick / TICKS, 1);
      const heard = script.cues.filter((c) => c.kind === "sound" && c.sound.startsWith("pole"));
      expect(heard.map(({ t }) => t)).toEqual(part === "steel" ? [pole.t, pole.t] : [pole.t]);
      expect(script.revealAt - pole.t).toBeGreaterThan(0.48);
      const end = script.ball.at(-1)!;
      expect(end.kind).toBe("dead");
      // Back on the field, and nothing sinks into the grass.
      const [x, y, z] = sampleBall(script, end.t0 + 1)!;
      expect(y).toBeGreaterThan(0);
      expect(distanceToWall(x, z)).toBeGreaterThan(0);
    },
    60000,
  );
});
