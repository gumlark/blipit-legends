import { distance } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { roleOf } from "../timeline/inPlay";

const FRAME = 1 / 60;
/** Meters the ball may go from one picture to the next: faster than any throw. */
const FARTHEST = 50 * FRAME;
/** Games in which a throw hits a runner. It happens about once in thirty. */
const GAMES = [1031, 3055, 4039];

it.each(GAMES)(
  "game %i: a throw comes off the runner it hits, where he is seen",
  async (seed) => {
    const game = startEngineGame(seed, {}, await loadGameEngine());
    const all = new Map<number, PlayEvent>();
    game.playOut(() => game.events().forEach((event) => all.set(event.seq, event)));
    let seen = 0;
    for (const event of all.values()) {
      if (event.kind !== "pitch") continue;
      const struck = event.recorded?.steps?.find((step) => step.type === "struck");
      const move = event.moves.find(({ playerId }) => playerId === struck?.runner);
      if (!struck?.path || !move) continue;
      seen += 1;
      const script = buildPlayScript(event, {
        ...{ stage: null, pacing: "realistic" },
        movement: currentMovement,
      });
      const blow = struck.path.startTick + struck.path.strikes![0].tick;
      const t = contactOf(script) + blow / 50;
      const runner = script.actors.find(({ role }) => role === roleOf(move))!;
      const [x, y, z] = sampleBall(script, t)!;
      const { pose, root } = sampleActor(runner, t);
      // In a slide the hips are well ahead of the spot where he went down.
      const [sin, cos] = [Math.sin(root.yaw), Math.cos(root.yaw)];
      const [right, , ahead] = pose.pelvis;
      const hips = [
        root.at[0] + right * cos + ahead * sin,
        root.at[1] - right * sin + ahead * cos,
      ] as const;
      expect(distance([x, z], hips)).toBeLessThan(0.9);
      expect(y).toBeLessThan(2);
      for (let when = t - 0.3; when < t + 1; when += FRAME) {
        const [a, b] = [sampleBall(script, when)!, sampleBall(script, when + FRAME)!];
        expect(Math.hypot(...a.map((v, i) => v - b[i]))).toBeLessThan(FARTHEST);
      }
    }
    expect(seen).toBeGreaterThan(0);
  },
  60_000,
);
