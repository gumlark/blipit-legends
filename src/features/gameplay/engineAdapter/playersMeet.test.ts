import type { BatPhysics, GameEvent } from "@blipit/engine";
import { advance, createGame } from "@blipit/engine";
import { TEAM_KINDS, testSetup } from "@blipit/engine/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { runnerSpot, trunkOf } from "../../../../packages/engine/src/physics";
import { loadGamePhysics } from "./physics";

type Fell = Extract<GameEvent, { type: "fell" }>;
/** Metres between the middles of two average players whose bones touch. */
const BONES = 2 * trunkOf().core;

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

describe("players in a whole game", () => {
  it("never go through each other, and two who crash go down and get up again", () => {
    // In this game the first baseman runs into somebody on his way to the ball.
    let game = createGame(testSetup(3003, { spread: TEAM_KINDS.generated }));
    const falls: Fell[] = [];
    const down = new Set<string>();
    let nearest = Infinity;
    while (game.phase.at !== "final") {
      const step = advance(game, { physics, until: "tick" });
      game = step.game;
      falls.push(...step.events.filter((e): e is typeof e & Fell => e.type === "fell"));
      const play = game.phase.at === "live" ? game.phase.play : null;
      if (!play) continue;
      const upright = [
        ...play.fielders.filter((f) => !f.skid && !f.lunge).map((f) => [f.x, f.z] as const),
        ...play.runners.filter((r) => r.done === null && !r.slide).map((r) => runnerSpot(r)),
      ];
      for (const [i, a] of upright.entries())
        for (const b of upright.slice(i + 1))
          nearest = Math.min(nearest, Math.hypot(a[0] - b[0], a[1] - b[1]));
      for (const f of play.fielders) if (f.skid) down.add(f.id);
    }
    expect(nearest).toBeGreaterThan(BONES * 0.9);
    expect(falls).toHaveLength(2);
    expect(falls.map((f) => f.by).sort()).toEqual(falls.map((f) => f.who).sort());
    for (const fell of falls) {
      expect(down).toContain(fell.who);
      expect(fell.stands).toBeGreaterThan(fell.tick);
    }
  }, 60_000);
});
