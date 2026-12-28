import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { battedKeys, TICKS } from "./recordedBall";

// A low running catch must never turn into a short hop in the picture.
// The last two end the half. These are full games, with real fielding decisions.
it.each([
  { seed: 10, pitch: 63, batter: "H9", fielder: "A6" },
  { seed: 40, pitch: 62, batter: "H8", fielder: "A6" },
  { seed: 73, pitch: 157, batter: "H8", fielder: "A7" },
])(
  "keeps the ball above grass through the catch in game $seed, pitch $pitch",
  ({ seed, pitch, batter, fielder }) => {
    const game = startEngineGame(seed);
    let checked = false;
    game.playOut(() => {
      // Pickoffs and changes can move the event number without changing the delivery.
      if (checked || game.session().running.game.now.pitchNo !== pitch) return;
      const event = game.events().findLast((e) => e.kind === "pitch");
      if (event?.kind !== "pitch" || !event.recorded?.path) return;
      const { path, steps } = event.recorded;
      const step = steps.find((s) => s.type === "fielded");
      if (step?.type !== "fielded") throw Error("missing catch");
      expect(event.batterId).toBe(batter);
      expect(step.by).toBe(fielder);
      expect(step.inAir).toBe(true);
      expect(step.tick).toBeLessThan(path.lands);
      const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
      expect(script.hit?.chased).toBe(true);
      const contact = contactOf(script);
      const t = contact + step.tick / TICKS;
      const below = path.points.find(([tick]) => tick === step.tick)?.[2];
      expect(below).toBeGreaterThan(0);
      const flight = script.ball.find(
        (b) => b.kind === "flight" && Math.abs(b.t0 - contact) < 1e-5,
      );
      if (flight?.kind !== "flight") throw Error("missing flight");
      expect(flight.t1).toBeCloseTo(t, 5);
      expect(flight.to[1] - BALL_RADIUS).toBeCloseTo(below!, 5);
      expect(sampleBall(script, t)?.[1]).toBeCloseTo(flight.to[1], 5);
      // Continuing the unfielded trajectory must still produce a real bounce.
      const keys = battedKeys(path, { t0: 0, from: flight.from });
      const ground = keys.findIndex((k) => k.t === path.lands / TICKS);
      expect(ground).toBeGreaterThan(0);
      expect(keys[ground].at[1]).toBe(BALL_RADIUS);
      expect(keys[ground + 1].at[1]).toBeGreaterThan(BALL_RADIUS);
      checked = true;
    });
    expect(checked).toBe(true);
  },
  30000,
);
