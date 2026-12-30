import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { DEFENSIVE_POSITIONS, distance } from "@blipit/scene3d/field/geometry";
import { isLocomotion } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, PathKey } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";
import type { Bag } from "./fielding";
import { bagSpot, offBag } from "./fielding";
import { spotAt } from "./keepApart";
import type { ScriptDraft } from "./scriptDraft";

/** Metres from middle to middle below which a runner goes through a fielder, and what is left instead. */
const TOUCHING = 0.95;
const ROOM = 1.15;
/** Seconds over which somebody comes off their line before they stop, and gets back on it. */
const EASE = 1.5;
/** Shorter than this, seconds, a run leaves no time to end up anywhere else. */
const LEAST = 0.7;
/** Seconds before and after a catch in which a glove belongs where the ball comes. */
const HANDS_FULL = [1.1, 0.6] as const;
/** Metres round a bag within which a fielder is there for the bag. */
const AT_BAG = 1.3;
const STEP = 0.1;
const DIRECTIONS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

type Span = readonly [from: number, to: number];
const meet = (a: Span, b: Span): boolean => a[0] < b[1] && b[0] < a[1];

/** Where somebody waits between two runs, and the runs that take them there and away. */
interface Stay {
  span: Span;
  came: Span;
  leaves: Span | null;
}

const staysOf = ({ segments }: ActorTrack, until: number): Stay[] => {
  const runs: [number, number][] = [];
  for (const { motion, t0, t1 } of segments) {
    if (!isLocomotion(motion)) continue;
    const last = runs.at(-1);
    if (last && t0 - last[1] < 0.05) last[1] = t1;
    else runs.push([t0, t1]);
  }
  return runs.map((came, i) => {
    const leaves = runs[i + 1] ?? null;
    return { came, leaves, span: [came[1], leaves?.[0] ?? until] };
  });
};

const smooth = (k: number): number => {
  const s = Math.min(1, Math.max(0, k));
  return s * s * (3 - 2 * s);
};

/** How much of the way aside somebody is: eased into on the way there, and out of on the way on. */
const shareAt = ({ came, leaves }: Stay, t: number): number => {
  const inBy = Math.min(EASE, came[1] - came[0]);
  if (t <= came[1]) return smooth(1 - (came[1] - t) / inBy);
  return leaves && t > leaves[0]
    ? 1 - smooth((t - leaves[0]) / Math.min(EASE, leaves[1] - leaves[0]))
    : 1;
};

/** Seconds of the play in which a fielder has the ball, or is about to. */
const busyWith = (draft: ScriptDraft, { track }: ActorDraft): Span[] =>
  draft.ball.flatMap((ball) =>
    ball.kind === "held" && ball.by === track.role
      ? [[ball.t0 - HANDS_FULL[0], ball.t1 + HANDS_FULL[1]] as const]
      : [],
  );

/**
 * The engine sends whoever covers a bag to the middle of it, where the runners go too. Whoever gets
 * no throw there waits beside it, and nobody else waits where a runner comes by. They end their run
 * there, so there is no extra step, and nothing about the ball or the runners changes.
 */
export const outOfTheWay = (
  draft: ScriptDraft,
  {
    since,
    until,
    caught = Infinity,
    awaits = [],
  }: {
    since: number;
    until: number;
    /** When the ball is caught. Nobody makes room before that for what the runners do after it. */
    caught?: number;
    /** Throws somebody waits for that get away: until then they wait as for any other. */
    awaits?: { role: ActorRole; t: number }[];
  },
): void => {
  const actors = [...draft.actors.values()];
  const runners = actors.filter(({ track }) => /^(?:batter|runner_)/.test(track.role));
  const times = (span: Span): number[] => {
    const [from, to] = [Math.max(since, span[0]), Math.min(until, span[1])];
    return Array.from(
      { length: Math.max(0, Math.ceil((to - from) / STEP)) },
      (_, i) => from + i * STEP,
    );
  };
  /** Metres that everybody running the bases leaves this spot, over that time. */
  const nearest = (at: GroundPoint, span: Span, enough = 0): number => {
    let metres = Infinity;
    for (const { track } of runners)
      for (const t of times(span)) {
        if (t < track.visible[0] || t > track.visible[1]) continue;
        metres = Math.min(metres, distance(spotAt(track.path, t), at));
        if (metres < enough) return metres;
      }
    return metres;
  };

  for (const role of DEFENSIVE_POSITIONS) {
    const actor = draft.actors.get(role);
    if (!actor) continue;
    const { track } = actor;
    const busy = [
      ...busyWith(draft, actor),
      ...awaits
        .filter((one) => one.role === role)
        .map(({ t }): Span => [t - HANDS_FULL[0], t + HANDS_FULL[1]]),
    ];
    for (const stay of staysOf(track, until)) {
      const { span, came } = stay;
      if (came[0] < since || came[1] - came[0] < LEAST) continue;
      // Beside the bag from the start of the run, so the catch has to be over by then.
      if (busy.some((one) => meet(one, [Math.max(came[0], came[1] - EASE), span[1]]))) continue;
      const here = spotAt(track.path, span[0]);
      const seen: Span = came[1] - EASE < caught ? [span[0], Math.min(span[1], caught)] : span;
      const bag = ([0, 1, 2, 3] as const).find((one: Bag) => distance(bagSpot(one), here) < AT_BAG);
      // Whoever was on this bag may have to come back to it, on a hit as well as on a catch.
      const theirs =
        bag !== undefined && runners.some(({ track: one }) => one.role === `runner_${bag + 1}`);
      if (!theirs && nearest(here, seen, TOUCHING) >= TOUCHING) continue;
      const spots: GroundPoint[] = [
        ...(bag === undefined ? [] : [offBag(bag)]),
        ...[1.2, 1.6, 2, 2.6].flatMap((far) =>
          DIRECTIONS.map(
            (way): GroundPoint => [here[0] + Math.sin(way) * far, here[1] + Math.cos(way) * far],
          ),
        ),
      ];
      const others = actors.filter((one) => one !== actor && !runners.includes(one));
      const free = (at: GroundPoint) =>
        nearest(at, seen, ROOM) >= ROOM &&
        others.every(({ track: { path } }) =>
          [span[0], (span[0] + span[1]) / 2, span[1]].every(
            (t) => distance(spotAt(path, t), at) > ROOM,
          ),
        );
      const spot = spots.find(free);
      if (!spot) continue;
      const by: GroundPoint = [spot[0] - here[0], spot[1] - here[1]];
      track.path = track.path.map((key): PathKey => {
        const k = key.t < came[0] ? 0 : shareAt(stay, key.t);
        return k ? { ...key, at: [key.at[0] + by[0] * k, key.at[1] + by[1] * k] } : key;
      });
    }
  }
};
