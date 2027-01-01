import { distance } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { solePoint } from "@blipit/scene3d/motion/reach";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { filmPlays } from "./filmPlays.testHelper";
import type { PlayScript } from "./playScript";

const DEG = Math.PI / 180;
const FRAME = 1 / 30;
/** A sole this close to the ground carries weight. */
const PLANTED = 0.004;
/** With the heel up this far, a foot may pivot on its ball. */
const HEEL_UP = 12 * DEG;
const MOST_PER_FRAME = 4 * DEG;
/** Runners take a bend at speed on feet that turn with them a little. */
const ON_A_BEND = 6 * DEG;
const RUNNING = new Set(["jog", "run"]);

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Hitters turn on the balls of both feet as they swing and come back; the clips are judged alone. */
const SWINGS = new Set(["bat_swing", "bat_recover", "bat_loosen"]);

/** Moments at which someone rotates on a foot that is flat on the ground. */
const spinsOf = (track: ActorTrack, from: number, until: number): string[] => {
  const spins: string[] = [];
  const planted: Record<"l" | "r", number | null> = { l: null, r: null };
  for (let t = from; t < until; t += FRAME) {
    const { pose, root, scale } = sampleActor(track, t);
    for (const side of ["l", "r"] as const) {
      const [yaw, pitch] = side === "l" ? pose.footRotL : pose.footRotR;
      const [x, y, z] = toWorld(root, scale, solePoint(pose, side));
      const flat = y - groundHeight(x, z) < PLANTED && pitch < HEEL_UP;
      const facing = yaw + root.yaw;
      const was = planted[side];
      planted[side] = flat ? facing : null;
      if (!flat || was === null) continue;
      const degrees = Math.abs(wrap(facing - was));
      const motion = track.segments.filter((s) => s.t0 <= t).pop()?.motion;
      const most = RUNNING.has(motion ?? "") ? ON_A_BEND : MOST_PER_FRAME;
      if (degrees > most && !SWINGS.has(motion ?? ""))
        spins.push(`${track.role} ${motion} ${side} ${(degrees / DEG).toFixed(0)}° at ${t.toFixed(2)}`); // prettier-ignore
    }
  }
  return spins;
};

/** Does someone go anywhere or turn round in this stretch? */
const travels = (track: ActorTrack, from: number, to: number): boolean => {
  const start = sampleRoot(track, from);
  for (let t = from + 0.1; t < to; t += 0.1) {
    const { at, yaw } = sampleRoot(track, t);
    if (distance(at, start.at) > 0.05 || Math.abs(wrap(yaw - start.yaw)) > 2 * DEG) return true;
  }
  return false;
};

/** Seconds looked at of a movement on one spot: longer ones go round and round. */
const ON_THE_SPOT = 1;

/**
 * Every walk and turn is looked at from end to end. What people do without leaving their spot is
 * the same play after play, so each movement of that sort is looked at once.
 */
const spinsIn = (scripts: PlayScript[]): { spins: string[]; walks: number } => {
  const spins: string[] = [];
  const seen = new Set<string>();
  let walks = 0;
  for (const script of scripts) {
    for (const track of script.actors) {
      const until = Math.min(script.duration, track.visible[1]);
      track.segments.forEach(({ motion, params, t0 }, i) => {
        const from = Math.max(t0, track.visible[0]);
        let to = Math.min(until, track.segments[i + 1]?.t0 ?? until);
        if (from >= to) return;
        if (travels(track, from, to)) walks += 1;
        else {
          const key = `${track.segments[i - 1]?.motion}>${motion} ${params.side}`;
          if (seen.has(key)) return;
          seen.add(key);
          to = Math.min(to, from + ON_THE_SPOT);
        }
        // From a frame before, so that the change into the movement is seen too.
        const start = Math.max(track.visible[0], from - FRAME);
        spins.push(...spinsOf(track, start, to).map((spin) => `#${script.event.seq} ${spin}`));
      });
    }
  }
  return { spins, walks };
};

/** One play for each kind of walk and turn, and the pitch after it, where the next one walks up. */
const REALISTIC = ["strikeout", "walk", "half", "single", "pitching_change", "pinch_hitter"];
/** At the quicker paces, the walks that have to be hurried. */
const HURRIED = ["strikeout", "walk", "half"];

const isKind = (event: PlayEvent, kind: string): boolean => {
  if (event.kind !== "pitch") return event.kind === kind;
  if (kind === "half") return !!event.endsHalf;
  return event.result === kind || event.outcome === kind;
};

const filmWalks = (kinds: string[], pacing: "realistic" | "brisk" | "fast"): PlayScript[] => {
  const wanted = new Set(kinds);
  return [42, 3].flatMap((seed) => {
    const { events } = playGame(seed);
    const picked = new Set<number>();
    for (const kind of wanted) {
      const i = events.findIndex((event) => isKind(event, kind));
      if (i < 0) continue;
      wanted.delete(kind);
      picked.add(i).add(i + 1);
    }
    return filmPlays(events, (_, i) => picked.has(i), pacing);
  });
};

it.each(["realistic", "brisk", "fast"] as const)(
  "nobody turns on a planted foot, %s",
  (pacing) => {
    const kinds = pacing === "realistic" ? REALISTIC : HURRIED;
    const scripts = filmWalks(kinds, pacing);
    expect(scripts.length).toBeGreaterThanOrEqual(2 * kinds.length - 2);
    const { spins, walks } = spinsIn(scripts);
    expect(walks).toBeGreaterThan(80);
    // At Fast someone may have to turn right round in no time, and slips for a single frame.
    const allowed = pacing === "fast" ? 2 : 0;
    expect(spins.length, spins.slice(0, 15).join("\n")).toBeLessThanOrEqual(allowed);
  },
  120_000,
);
