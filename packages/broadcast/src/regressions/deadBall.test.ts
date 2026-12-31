import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { distance } from "./games.testHelper";

/** Metres a second that the fastest runners reach. */
const FASTEST = 10.5;

const isDead = (event: PlayEvent) =>
  event.kind === "pitch" &&
  event.recorded?.steps.some((step) => step.type === "ballOver" && step.how === "outOfPlay");

/** A dead ball gives the bases at once. The runners still have to get there. */
it.each([
  { seed: 10, of: "a throw past first" },
  { seed: 15, of: "a wild pitch" },
])(
  "runs to the bases that $of into the dugout gives",
  async ({ seed }) => {
    const game = startEngineGame(seed, {}, await loadGameEngine());
    const events = new Map<number, PlayEvent>();
    game.playOut(() => (game.events() as PlayEvent[]).forEach((e) => events.set(e.seq, e)));
    const dead = [...events.values()].filter(isDead);
    expect(dead.length).toBeGreaterThan(0);

    for (const event of dead) {
      const { actors, duration } = buildPlayScript(event, {
        stage: null,
        pacing: "realistic",
        movement: currentMovement(),
      });
      const runs = actors.flatMap((track) => {
        if (track.role !== "batter" && !track.role.startsWith("runner")) return [];
        // The first steps out of the box belong to the end of the swing.
        const from =
          track.role === "batter" ? track.segments.find((s) => s.motion === "run")?.t0 : 0;
        if (from === undefined) return [];
        const ends = Math.min(duration, track.visible[1]) - 0.1;
        const speeds: number[] = [];
        for (let t = Math.max(from, track.visible[0]) + 0.1; t < ends; t += 0.05)
          speeds.push(distance(sampleRoot(track, t).at, sampleRoot(track, t + 0.05).at) / 0.05);
        return [Math.max(...speeds)];
      });
      expect(runs.length).toBeGreaterThan(0);
      expect(Math.max(...runs)).toBeGreaterThan(5);
      expect(Math.max(...runs)).toBeLessThan(FASTEST);
    }
  },
  60_000,
);
