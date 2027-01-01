import type { Track } from "@blipit/engine";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance } from "@blipit/scene3d/field/geometry";
import { smooth } from "@blipit/scene3d/motion/vec";
import type { PathKey } from "@blipit/scene3d/timeline/types";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";

import type { ActorDraft } from "./actorDraft";
import type { Bag } from "./fielding";
import { bagSpot } from "./fielding";
import { spotOn, type Stop, wayOf } from "./followTrack";
import { headingChange, spotAt } from "./keepApart";
import { TICKS } from "./recordedBall";

type Participant = Pick<ActorDraft, "track" | "where" | "followed">;
interface Cast {
  actors: ReadonlyMap<ActorDraft["track"]["role"], Participant>;
}

/** Seconds between the spots that a changed way is led through. */
const STEP = 0.1;
/** Seconds over which somebody gets from the drawn way onto the engine's, and back off it. */
const EASES = 0.8;
/** Metres a second that he makes up on the way there, at most. */
const CATCHES_UP = 1.5;
/** Seconds after a bump for which whoever stays on his feet is where the engine has him. */
const SHAKEN = 0.5;
/** Metres beside the base path from which a runner went around somebody. */
const BESIDE = 0.05;
/** Metres from a bag in which a runner is drawn with his own steps. */
const [AT_BAG, NEAR_BAG] = [1.5, 4];

/** The same way with something added to it from `from` to `until`, and the walker turned with it. */
const moved = (
  path: readonly PathKey[],
  [from, until]: readonly [number, number],
  by: (t: number, at: GroundPoint) => GroundPoint,
): PathKey[] => {
  const yawAt = (t: number): number | undefined => {
    const next = path.findIndex((key) => key.t > t);
    if (next < 1) return path.at(next < 0 ? -1 : 0)!.yaw;
    const [a, b] = [path[next - 1], path[next]];
    if (a.yaw === undefined || b.yaw === undefined) return a.yaw ?? b.yaw;
    const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    return a.yaw + (turn * (t - a.t)) / Math.max(1e-6, b.t - a.t);
  };
  const extra: PathKey[] = [];
  for (let t = from; t <= until; t += STEP)
    if (!path.some((key) => Math.abs(key.t - t) < STEP / 4))
      extra.push({ t, at: spotAt(path, t), yaw: yawAt(t) });
  // Two keys at one moment stay in their order.
  const before = [...path, ...extra].sort((a, b) => a.t - b.t);
  const after = before.map((key): PathKey => {
    if (key.t < from || key.t > until) return key;
    const [x, z] = by(key.t, key.at);
    return { ...key, at: [key.at[0] + x, key.at[1] + z] };
  });
  return after.map((key, i) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(after.length - 1, i + 1)];
    if (key.yaw === undefined || key.t < from || key.t > until) return key;
    const turn = headingChange([before[a].at, before[b].at], [after[a].at, after[b].at]);
    return { ...key, yaw: key.yaw + turn };
  });
};

const spotOnLeg = ([x, z]: GroundPoint, leg: number): { off: GroundPoint; metres: number } => {
  const [from, to] = [bagSpot(((leg + 3) % 4) as Bag), bagSpot((leg % 4) as Bag)];
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const k = Math.min(
    1,
    Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz)),
  );
  const off: GroundPoint = [x - from[0] - dx * k, z - from[1] - dz * k];
  return { off, metres: Math.hypot(...off) };
};

/** How far off the base path the engine had a runner who went around somebody. */
const asideOf = (way: readonly Stop[]): Stop[] =>
  way.map(({ t, at }) => {
    const { off, metres } = [0, 1, 2, 3]
      .map((leg) => spotOnLeg(at, leg))
      .sort((a, b) => a.metres - b.metres)[0];
    const bag = Math.min(...([0, 1, 2, 3] as const).map((n) => distance(at, bagSpot(n))));
    const share = metres < BESIDE ? 0 : smooth((bag - AT_BAG) / (NEAR_BAG - AT_BAG));
    return { t, at: [off[0] * share, off[1] * share] };
  });

/** A runner goes around whoever plays the ball in his way, as he did in the engine. */
const stepAround = (actor: Participant, way: readonly Stop[]): void => {
  const aside = asideOf(way);
  const first = aside.findIndex(({ at }) => at[0] || at[1]);
  if (first < 0) return;
  const last = aside.findLastIndex(({ at }) => at[0] || at[1]);
  const window = [aside[Math.max(0, first - 1)].t, aside[Math.min(aside.length - 1, last + 1)].t];
  actor.track.path = moved(actor.track.path, [window[0], window[1]], (t) => spotOn(aside, t));
};

/** A slide goes beside the base path as well, and is drawn by itself. */
const untilHeSlides = (track: Track, playerId: string | null, contactAt: number): Stop[] => {
  const slides = (track.slides ?? []).filter(({ runner }) => runner === playerId);
  const starts = Math.min(...slides.map(({ start }) => contactAt + start / TICKS));
  return wayOf(track, playerId, contactAt).filter(({ t }) => t < starts);
};

export const runnersStepAround = (draft: Cast, track: Track, contactAt: number): void => {
  for (const actor of draft.actors.values()) {
    if (actor.track.role !== "batter" && !actor.track.role.startsWith("runner_")) continue;
    let way = untilHeSlides(track, actor.track.playerId, contactAt);
    // A runner can run straight to first, follow his recorded turn, then
    // take a planned path to second. Never bridge the turn with a second offset.
    for (const { from, until } of actor.followed ?? []) {
      stepAround(
        actor,
        way.filter(({ t }) => t < from),
      );
      way = way.filter(({ t }) => t > until);
    }
    stepAround(actor, way);
  }
};

/** Whoever ran into somebody is where the engine had him, and goes down if he did there. */
export const collide = (
  draft: Cast,
  { track, steps }: { track: Track; steps: readonly RecordedStep[] },
  contactAt: number,
): void => {
  const people = [...draft.actors.values()];
  for (const step of steps) {
    if (step.type !== "fell") continue;
    const [t, until] = [step.tick, step.stands].map((tick) => contactAt + tick / TICKS);
    for (const [id, stays] of [
      [step.who, until],
      [step.by, t + SHAKEN],
    ] as const) {
      const actor = people.find((one) => one.track.playerId === id);
      const way = wayOf(track, id, contactAt);
      if (!actor || way.length === 0) continue;
      const eases = (now: number): number =>
        Math.max(EASES, distance(spotOn(way, now), spotAt(actor.track.path, now)) / CATCHES_UP);
      const window = [Math.max(contactAt, t - eases(t)), stays + eases(stays)] as const;
      actor.track.path = moved(actor.track.path, window, (now, at) => {
        const share = smooth(
          Math.min(
            (now - window[0]) / Math.max(1e-6, t - window[0]),
            (window[1] - now) / (window[1] - stays),
            1,
          ),
        );
        const there = spotOn(way, now);
        return [(there[0] - at[0]) * share, (there[1] - at[1]) * share];
      });
      if (id !== step.who) continue;
      const [before, blow] = [spotOn(way, t - 0.3), spotOn(way, t - 0.1)];
      const { yaw } = actor.where(t);
      // He doesn't turn while he is down.
      actor.track.path = actor.track.path.map((key) =>
        key.t > t && key.t < until ? { ...key, yaw } : key,
      );
      const velocity = [(blow[0] - before[0]) / 0.2, (blow[1] - before[1]) / 0.2] as const;
      actor.track.knockedDown = [
        ...(actor.track.knockedDown ?? []),
        { t, until, push: step.push, velocity },
      ];
    }
  }
};
