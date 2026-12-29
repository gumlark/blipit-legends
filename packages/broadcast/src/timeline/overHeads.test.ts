import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { jointsOf } from "../regressions/games.testHelper";
import { buildPlayScript } from "./buildScript";

it.each([
  // The shortstop throws to first, right past the runner on second.
  ["a runner's helmet", 99, 73, "runner_2"],
  // The shortstop's throw gets past first, where the batter runs through.
  ["the batter on a wild throw", 2026, 55, "batter"],
] as const)("throws over a man in the way: %s", async (_, seed, play, role) => {
  const game = startEngineGame(seed, {}, await loadGameEngine());
  for (let n = 0; n < 200 && !game.events().some(({ seq }) => seq >= play); n++) game.pitch();
  const event = game.events().find(({ seq }) => seq === play)!;
  const movement = currentMovement();
  const { ball, actors } = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
  const inTheWay = actors.find((actor) => actor.role === role)!;
  const start = ball.findIndex(({ kind }, i) => {
    const before = ball[i - 1];
    return kind === "flight" && before?.kind === "held" && before.by === "SS";
  });
  const caught = ball.findIndex(({ kind }, i) => i > start && kind === "held");
  const throwing = ball.slice(start, caught < 0 ? undefined : caught);
  const bodies = throwing.flatMap((leg) => {
    if (leg.kind !== "flight") return [];
    return Array.from({ length: 20 }, (_, k) => {
      const t = leg.t0 + ((leg.t1 - leg.t0) * k) / 20;
      const { root, scale, pose } = sampleActor(inTheWay, t);
      const { head, spine_03: chest, pelvis } = jointsOf(pose);
      const [x, y, z] = flightPosition(leg, t);
      const off = ([hx, hy, hz]: Vec3, up = 0) => Math.hypot(hx - x, hy + up - y, hz - z);
      const at = (joint: Vec3) => toWorld(root, scale, joint);
      return Math.min(off(at(head), 0.1), off(at(chest)), off(at(pelvis)));
    });
  });
  expect(Math.min(...bodies)).toBeGreaterThan(0.29);
  expect(Math.min(...bodies)).toBeLessThan(1);
  // Backspin all the way in the air, on the way up and down.
  const [first, last] = [throwing[0], throwing[throwing.length - 1]];
  expect(first).toHaveProperty("spin");
  if (role === "runner_2") expect(last).toHaveProperty("spin", (first as { spin?: Vec3 }).spin);
});
