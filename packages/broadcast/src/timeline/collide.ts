import type { Track } from "@blipit/engine";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance } from "@blipit/scene3d/field/geometry";
import { smooth } from "@blipit/scene3d/motion/vec";
import { turnBy } from "@blipit/scene3d/timeline/sampling";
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
  anchors: readonly number[] = [],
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
  const add = (t: number): void => {
    extra.push({ t, at: spotAt(path, t), yaw: yawAt(t) });
  };
  // Interpolating across impact would miss it, even if a regular sample fell close by.
  for (const t of new Set(anchors)) if (!path.some((key) => key.t === t)) add(t);
  for (let t = from; t <= until; t += STEP)
    if (
      !path.some((key) => Math.abs(key.t - t) < STEP / 4) &&
      !anchors.some((when) => Math.abs(when - t) < STEP / 4)
    )
      add(t);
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
    if (anchors.length && (key.t === from || key.t === until)) return key;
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
  actor.track.path = moved(
    actor.track.path,
    [window[0], window[1]],
    (t) => spotOn(aside, t),
    window,
  );
};

/** Keep displacements out of both the recorded limb path and the drawn
 * slide through recovery. On an overthrow a new run may follow either. */
export const runnersStepAround = (draft: Cast, track: Track, contactAt: number): void => {
  for (const actor of draft.actors.values()) {
    const { role, playerId, segments } = actor.track;
    if (role !== "batter" && !role.startsWith("runner_")) continue;
    let way = wayOf(track, playerId, contactAt);
    const drawn = [...(actor.followed ?? [])];
    for (const { motion, t0, t1 } of segments)
      if (motion.startsWith("slide_")) drawn.push({ from: t0, until: t1 });
    for (const slide of track.slides ?? []) {
      if (slide.runner !== playerId) continue;
      const last = Math.max(
        slide.start,
        slide.retouch ?? slide.contact ?? 0,
        slide.points.at(-1)?.[0] ?? 0,
      );
      drawn.push({ from: contactAt + slide.start / TICKS, until: contactAt + last / TICKS });
    }
    // Intervals can overlap. Consume each sample once and never interpolate
    // a correction across a slide, a wait on the bag or a followed turn.
    for (const { from, until } of drawn.sort((a, b) => a.from - b.from)) {
      stepAround(
        actor,
        way.filter(({ t }) => t < from),
      );
      way = way.filter(({ t }) => t > until);
    }
    stepAround(actor, way);
  }
};

/** Peak slope of smooth, whose derivative is 30 k² (1 − k)². */
const PEAK = 1.875;

/** Ease a fixed offset. Chasing a moving gap would add its velocity as well.
 * With less time, mix in just enough straight travel to stay under the peak. */
const transition = ([x, z]: GroundPoint, available: number) => {
  const least = Math.hypot(x, z) / CATCHES_UP;
  const seconds = Math.max(least, Math.min(available, Math.max(EASES, least * PEAK)));
  const blend = least ? Math.min(1, (seconds / least - 1) / (PEAK - 1)) : 1;
  const offset = (away: number): GroundPoint => {
    if (away >= seconds) return [0, 0];
    const k = 1 - away / seconds;
    const share = k + blend * (smooth(k) - k);
    return [x * share, z * share];
  };
  return { seconds, offset };
};

const joinRecording = (
  { track }: Participant,
  way: Stop[],
  contactAt: number,
  t: number,
  stays: number,
  previous: number,
  slide: number,
): PathKey[] => {
  const { path } = track;
  const gap = (now: number, at = spotAt(path, now)): GroundPoint => {
    const there = spotOn(way, now);
    return [there[0] - at[0], there[1] - at[1]];
  };
  // Leave a catch or throw in place whenever the distance allows.
  const targets = track.reaches.filter(({ target }) => target).map((reach) => reach.t);
  const before = Math.max(contactAt, ...targets.filter((when) => when < t));
  const after = Math.min(slide, ...targets.filter((when) => when > stays));
  const approach = transition(gap(t), t - before);
  const depart = transition(gap(stays), after - stays);
  // If even a straight approach needs more time, start earlier. If the whole
  // path is too short, its first spot carries only the unavoidable remainder.
  const start = approach.seconds === t - before ? before : t - approach.seconds;
  // If a new approach would move an earlier impact or recovery, follow
  // the recording between the two contacts instead of stacking offsets.
  const bridge = start < previous;
  const from = Math.max(Math.min(path[0].t, t), start, previous);
  // Respect the first measured slide sample even when a long correction
  // would otherwise keep pulling the runner off the slide.
  const end = Math.min(slide, depart.seconds === after - stays ? after : stays + depart.seconds);
  return moved(
    path,
    [from, end],
    (now, at) => {
      if (now < t && !bridge) return approach.offset(t - now);
      if (now > stays)
        return depart.offset(
          now === end ? depart.seconds : ((now - stays) * depart.seconds) / (end - stays),
        );
      return gap(now, at);
    },
    [from, Math.max(t, from), stays, end],
  );
};

/** Whoever ran into somebody is where the engine had him, and goes down if he did there. */
export const collide = (
  draft: Cast,
  { track, steps }: { track: Track; steps: readonly RecordedStep[] },
  contactAt: number,
): void => {
  const people = [...draft.actors.values()];
  const through = new Map<string, number>();
  for (const step of steps) {
    if (step.type !== "fell") continue;
    const [t, until] = [step.tick, step.stands].map((tick) => contactAt + tick / TICKS);
    for (const [id, stays] of [
      [step.who, until],
      [step.by, t + SHAKEN],
    ] as const) {
      // If both fall, each has his own recovery. Do not add a second correction for the same blow.
      if (
        id !== step.who &&
        steps.some((other) => other.type === "fell" && other.tick === step.tick && other.who === id)
      )
        continue;
      const actor = people.find((one) => one.track.playerId === id);
      const way = wayOf(track, id, contactAt);
      if (!actor || way.length === 0) continue;
      const previous = through.get(id) ?? -Infinity;
      // The route drawn for a continuous run may already be past the next
      // bag when a fallen runner gets up. Stay on the recorded path through
      // the remaining standing touches. A slide owns its own approach.
      let throughTouch = stays;
      const slide = Math.min(
        ...(track.slides ?? [])
          .filter((s) => s.runner === id && s.start >= step.tick)
          .map((s) => contactAt + s.start / TICKS),
      );
      if (id === step.who) {
        for (const touch of steps) {
          if (touch.type !== "touched" || touch.runner !== id) continue;
          const at = contactAt + touch.tick / TICKS;
          if (at >= slide || at <= throughTouch || at > way[way.length - 1].t) continue;
          throughTouch = at;
          if (
            !actor.track.standingPlant &&
            (touch.bag === 2 || touch.bag === 3) &&
            steps.some((s) => s.type === "touched" && s.runner === id && s.tick > touch.tick)
          ) {
            actor.track.standingPlant = { bag: touch.bag === 2 ? 1 : 2, at, through: true };
          }
        }
      }
      if (throughTouch > previous) {
        actor.track.path = joinRecording(
          actor,
          way,
          contactAt,
          t,
          throughTouch,
          previous,
          slide > throughTouch ? slide : Infinity,
        );
        through.set(id, throughTouch);
      }
      if (id !== step.who) continue;
      const [before, blow] = [spotOn(way, t - 0.3), spotOn(way, t - 0.1)];
      const { yaw } = actor.where(t);
      // He doesn't turn while he is down.
      actor.track.path = actor.track.path.map((key) => {
        if (key.t <= t) return key;
        if (key.t < until) return { ...key, yaw };
        // A runner starts almost still. Face the new leg over the first
        // quarter second of the rise instead of snapping at the stand tick.
        if (throughTouch > until && key.t < until + 0.25)
          return { ...key, yaw: turnBy(yaw, key.yaw ?? yaw, smooth((key.t - until) / 0.25)) };
        return key;
      });
      const velocity = [(blow[0] - before[0]) / 0.2, (blow[1] - before[1]) / 0.2] as const;
      actor.track.knockedDown = [
        ...(actor.track.knockedDown ?? []),
        { t, until, push: step.push, velocity },
      ];
    }
  }
};
