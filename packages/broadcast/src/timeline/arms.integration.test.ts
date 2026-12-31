import { armOutside } from "@blipit/scene3d/motion/testProbe";
import { holdsBat, sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import { battingSide } from "./cast";
import { filmPlays } from "./filmPlays.testHelper";
import type { PlayScript } from "./playScript";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

type Pacing = "realistic" | "brisk" | "fast";

/** A forearm may press on the chest, which gives; nearer the spine than this it is inside. */
const INSIDE = 0.68;
const FRAME = 1 / 30;

const armsInside = (track: ActorTrack, from: number, to: number, frame = FRAME): string[] => {
  const inside: string[] = [];
  for (let t = Math.max(from, track.visible[0]); t < Math.min(to, track.visible[1]); t += frame) {
    const { pose } = sampleActor(track, t);
    for (const side of ["l", "r"] as const) {
      const near = armOutside(pose, side);
      if (near >= INSIDE) continue;
      const { motion } = track.segments.filter((s) => s.t0 <= t).pop()!;
      inside.push(`${track.role} ${motion} ${side} ${near.toFixed(2)} at ${t.toFixed(2)}`);
    }
  }
  return inside;
};

/** Films events one after another, each from where the last one left everybody. */
const film = async (
  events: readonly PlayEvent[],
  pacing: Pacing,
  look: (script: PlayScript, event: PlayEvent) => void,
): Promise<void> => {
  let stage: Stage | null = null;
  for (const event of events) {
    await takeTurn();
    const script = buildPlayScript(event, { stage, pacing });
    stage = stageAfter(script);
    look(script, event);
  }
};

/** The first pinch hitter from each side of a few games, with the play before and the pitches after. */
const pinchHitters = (() => {
  const found = new Map<string, { side: string; id: string; around: PlayEvent[] }>();
  for (const seed of [2, 3, 5]) {
    const { events } = playGame(seed);
    events.forEach((event, i) => {
      if (event.kind !== "pinch_hitter") return;
      const side = battingSide(event.after, event.inId);
      if (found.has(side)) return;
      const around = events.slice(Math.max(0, i - 1), i + 3);
      found.set(side, { side, id: event.inId, around });
    });
  }
  return [...found.values()];
})();

describe("a pinch hitter", () => {
  it("comes in batting left and right in these games", () => {
    expect(new Set(pinchHitters.map(({ side }) => side))).toEqual(new Set(["L", "R"]));
  });

  it.each(["realistic", "brisk", "fast"] as const)(
    "strolls out on their own side of the bat, arms clear of the body, %s",
    async (pacing) => {
      for (const { side, id, around } of pinchHitters) {
        await film(around, pacing, (script, event) => {
          const hitter = script.actors.find((actor) => actor.playerId === id);
          if (!hitter) return;
          expect(armsInside(hitter, 0, script.duration)).toEqual([]);
          // Another pinch hitter may be sent up for them right after.
          if (event.kind !== "pinch_hitter" || event.inId !== id) return;
          expect(hitter.segments.every(({ params }) => params.side === side)).toBe(true);
          for (let t = 0; t < script.duration; t += 0.1)
            expect(sampleRoot(hitter, t).speed).toBeLessThan(2.4);
        });
      }
    },
    60_000,
  );
});

const kindOf = (event: PlayEvent): string => {
  if (event.kind === "steal") return `steal ${event.moves.map(({ to }) => to).join()}`;
  if (event.kind !== "pitch") return event.kind;
  const how = event.outcome === "in_play" ? event.result : event.outcome;
  return `${how}${event.endsHalf ? " ends the half" : ""}`;
};

/** The first play of each kind in two games with the pitch after it, and the last play of one. */
const filmKinds = (): PlayScript[] => {
  const seen = new Set<string>();
  return [42, 3].flatMap((seed) => {
    const { events } = playGame(seed);
    const picked = new Set<number>(seed === 42 ? [0, events.length - 1] : []);
    events.forEach((event, i) => {
      if (seen.has(kindOf(event))) return;
      seen.add(kindOf(event));
      picked.add(i).add(i + 1);
    });
    return filmPlays(events, (_, i) => picked.has(i));
  });
};

/** Seconds of a movement that are looked at: longer ones go round and round. */
const MOST_SECONDS = 1;
/** Seconds in which one movement has turned into the next. */
const CHANGE = 0.5;

// Everybody does the same few things play after play, so each movement is looked at once, and so
// is each change from one movement into another.
it("nobody's arms go through their body, whatever they come from or go to", async () => {
  const inside: string[] = [];
  const seen = new Set<string>();
  const isNew = (key: string): boolean => !seen.has(key) && !!seen.add(key);
  for (const script of filmKinds()) {
    await takeTurn();
    for (const track of script.actors) {
      const [shown, gone] = track.visible;
      const until = Math.min(script.duration, gone);
      track.segments.forEach(({ motion, t0 }, i) => {
        const end = Math.min(until, track.segments[i + 1]?.t0 ?? until);
        const from = Math.max(t0, shown);
        if (from >= end) return;
        const held = holdsBat(track, from) ? " with a bat" : "";
        const look = (start: number, to: number, frame: number): void => {
          const arms = armsInside(track, start, Math.min(to, until), frame);
          inside.push(...arms.map((arm) => `#${script.event.seq} ${arm}`));
        };
        const before = track.segments[i - 1]?.motion;
        const changes = before && isNew(`${before}>${motion}${held}`);
        // Frame by frame through the change, then more coarsely through the rest of the movement.
        if (changes) look(from, from + CHANGE, FRAME);
        if (isNew(`${motion}${held}`))
          look(from + (changes ? CHANGE : 0), Math.min(end, from + MOST_SECONDS), 3 * FRAME);
      });
    }
  }
  expect(seen.size).toBeGreaterThan(150);
  expect(inside.slice(0, 20)).toEqual([]);
}, 120_000);
