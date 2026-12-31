import { distance } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "../timeline/buildScript";
import { outOfReach } from "../timeline/comesDown";
import { segmentAt } from "./games.testHelper";

/** Metres between a glove and the ball that it takes. */
const CLOSE = 0.06;

/** Seconds in the air after which somebody can stand under a ball. */
const WAITS = 2;

/** How far from the glove every ball was that this game's fielders took. */
const catches = async (seed: number) => {
  const game = startEngineGame(seed, {}, await loadGameEngine());
  const events = new Map<number, PlayEvent>();
  game.playOut(() =>
    (game.events() as PlayEvent[]).forEach((event) => events.set(event.seq, event)),
  );
  const movement = currentMovement();
  return [...events.values()].flatMap((event) => {
    if (event.kind !== "pitch" || !event.recorded?.launch) return [];
    const { ball, actors } = buildPlayScript(event, { stage: null, pacing: "realistic", movement });
    return ball.flatMap((held, i) => {
      const comes = ball[i - 1];
      if (held.kind !== "held" || held.hand !== "glove" || comes?.kind !== "flight") return [];
      const track = actors.find(({ role }) => role === held.by)!;
      // Its way through the air is cut into several legs.
      const leaves = ball.findLastIndex((leg, at) => at < i && leg.kind !== "flight");
      const hit = ball[leaves + 1].t0;
      const { motion } = segmentAt(track, held.t0);
      const off = Math.hypot(...outOfReach(track, held.t0));
      const late = held.t0 - comes.t1;
      // How far the feet still go right before it, once he stands under a high one.
      const [now, before] = [held.t0, held.t0 - 0.45].map((t) => sampleRoot({ ...track }, t).at);
      // A line drive leaves him no time to stand still first.
      const waits = motion === "field_catch_high" && comes.t1 - hit > WAITS;
      const steps = waits ? distance(now, before) : 0;
      return [
        { steps, waits, seq: event.seq, by: held.by, motion, high: comes.to[1] > 1.8, off, late },
      ];
    });
  });
};

/**
 * Seen in recordings: about one ball in twenty stopped in the air up to 40 cm above a glove, and a
 * line drive half a metre beside one, from where it slid back into it.
 */
it.each([
  { seed: 14, jumps: 0 },
  { seed: 17, jumps: 1 },
])(
  "every ball is in the glove when it is caught, game $seed",
  async ({ seed, jumps }) => {
    const caught = await catches(seed);
    expect(caught.length).toBeGreaterThan(70);
    expect(caught.filter(({ high }) => high).length).toBeGreaterThan(10);
    expect(caught.filter(({ motion }) => motion === "field_leap").length).toBe(jumps);
    // A ball that comes down gets to a short arm by itself. One in five had him step for it.
    expect(caught.filter(({ waits }) => waits).length).toBeGreaterThan(4);
    expect(caught.filter(({ steps }) => steps > 0.05).length).toBeLessThan(2);
    // Written this way round, a place that isn't a number counts as a miss.
    expect(caught.filter(({ off, late }) => !(off <= CLOSE && late === 0))).toEqual([]);
  },
  60_000,
);
