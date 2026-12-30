import type { BatPhysics } from "@blipit/engine";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

type Hit = Parameters<NonNullable<BatPhysics["flyBall"]>>[0];

let physics: BatPhysics;
let flyBall: NonNullable<BatPhysics["flyBall"]>;
beforeAll(async () => {
  physics = await loadGamePhysics();
  flyBall = physics.flyBall!;
}, 60000);
afterEach(() => {
  physics.flyBall = flyBall;
});

const rad = Math.PI / 180;
const HARD = { speed: 45, angle: 24, spin: 180 };
/** A whole game in which every hard fly ball leaves the bat toward the pole, up to the first of them. */
const struck = async (spray: number) => {
  const across = HARD.speed * Math.cos(HARD.angle * rad);
  const toward = (ball: Hit): Hit => ({
    ...ball,
    position: { x: 0, y: 1, z: 0 },
    velocity: {
      x: across * Math.sin(spray * rad),
      y: HARD.speed * Math.sin(HARD.angle * rad),
      z: -across * Math.cos(spray * rad),
    },
    spin: { x: HARD.spin, y: 0, z: 0 },
    weather: { ...ball.weather, wind: [0, 0], celsius: 22 },
  });
  const isHard = ({ velocity: { x, y, z } }: Hit) => Math.hypot(x, z) > 30 && y > 12 && -z > 0;
  physics.flyBall = (ball, see) => flyBall(isHard(ball) ? toward(ball) : ball, see);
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
      expect(pole.speed).toBeLessThan(HARD.speed);
      expect(pole.t).toBeCloseTo(contactOf(script) + path!.leaves!.tick / TICKS, 1);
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
