import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { jointsOf } from "../regressions/games.testHelper";
import { buildPlayScript } from "./buildScript";

it("throws over a runner in the way, and not through the helmet", async () => {
  // The shortstop throws to first, right past the runner on second.
  const game = startEngineGame(99, {}, await loadGameEngine());
  for (let n = 0; n < 200 && !game.events().some(({ seq }) => seq >= 73); n++) game.pitch();
  const event = game.events().find(({ seq }) => seq === 73)!;
  const movement = currentMovement();
  const { ball, actors } = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
  const runner = actors.find(({ role }) => role === "runner_2")!;
  const nearest = ball.flatMap((seg, i) => {
    const before = ball[i - 1];
    if (seg.kind !== "flight" || before?.kind !== "held" || before.by !== "SS") return [];
    const legs = ball.slice(
      i,
      ball.findIndex(({ kind }, j) => j > i && kind === "held"),
    );
    return legs.flatMap((leg) => {
      if (leg.kind !== "flight") return [];
      return Array.from({ length: 20 }, (_, k) => {
        const t = leg.t0 + ((leg.t1 - leg.t0) * k) / 20;
        const { root, scale, pose } = sampleActor(runner, t);
        const [hx, hy, hz] = toWorld(root, scale, jointsOf(pose).head);
        const [x, y, z] = flightPosition(leg, t);
        return Math.hypot(hx - x, hy + 0.1 - y, hz - z);
      });
    });
  });
  expect(nearest.length).toBeGreaterThan(0);
  expect(Math.min(...nearest)).toBeGreaterThan(0.29);
  expect(Math.min(...nearest)).toBeLessThan(1);
});
