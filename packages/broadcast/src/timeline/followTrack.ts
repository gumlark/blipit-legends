import type { Track } from "@blipit/engine";
import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import {
  DEFENSIVE_POSITIONS,
  distance,
  fenceDistance,
  yawToward,
} from "@blipit/scene3d/field/geometry";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { isLocomotion, turnBy } from "@blipit/scene3d/timeline/sampling";

import type { ActorDraft } from "./actorDraft";
import { spotAt } from "./keepApart";
import { TICKS } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";

/** Where somebody was at a moment of the script. */
export interface Stop {
  t: number;
  at: GroundPoint;
}

/** Slower than this, metres a second, nobody is going anywhere. */
const STANDS = 0.7;
/** Samples a pause has to last to count as one. */
const PAUSE = 6;
/** Metres someone has to go for it to be worth showing. */
const WORTH_IT = 1.5;
/** Samples between two spots that a run is led through. */
const APART = 5;
/** Seconds and metres in which whoever is still running when the play ends pulls up. */
const PULLS_UP = { seconds: 0.8, metres: 1.6 };
/** Metres a second that no fielder runs faster than, and seconds lost at the start and the end. */
const FASTEST = 7.2;
const GETS_GOING = 0.4;

/** The way one player went, a tenth of a second apart. */
export const wayOf = (track: Track, playerId: string | null, t0: number): Stop[] => {
  const column = track.who.indexOf(playerId ?? "");
  if (column < 0) return [];
  return track.rows.map((row, i) => ({
    t: t0 + (track.from + i * track.every) / TICKS,
    at: [row[2 * column] / 100, row[2 * column + 1] / 100],
  }));
};

/** Metres somebody's middle stays off the fence, so that an arm at his side is not in it. */
const OFF_FENCE = 0.7;
const offTheFence = ([x, z]: GroundPoint): GroundPoint => {
  const angle = Math.atan2(x, -z);
  const [far, most] = [Math.hypot(x, z), fenceDistance(angle) - OFF_FENCE];
  if (Math.abs(angle) > Math.PI / 4 || far <= most) return [x, z];
  return [(x * most) / far, (z * most) / far];
};
/** The engine only knows a point, which may follow a home run right to the fence and past it. */
export const insideTheFence = (way: Stop[]): Stop[] =>
  way.map(({ t, at }) => ({ t, at: offTheFence(at) }));

/** Metres in front of the fence in which somebody who runs at it brakes. */
const BRAKES = 0.8;
/** Seconds after a catch until he brakes over all of that. */
const BRAKES_IN = 0.3;
/**
 * A catch on the run carries somebody on, and a ball against the fence is picked up in front of it.
 * Whoever would come too near slows down before the fence and is stopped by it, but not before
 * `caught`, or the glove would not get to the ball.
 */
export const brakeAtFence = (actor: ActorDraft, caught: number): void => {
  actor.track.path = actor.track.path.map((key) => {
    const [x, z] = key.at;
    const angle = Math.atan2(x, -z);
    if (Math.abs(angle) > Math.PI / 4) return key;
    const far = Math.hypot(x, z);
    const room = Math.max(0.01, BRAKES * Math.min(1, (key.t - caught) / BRAKES_IN));
    const over = far - (fenceDistance(angle) - OFF_FENCE - room);
    if (over <= 0) return key;
    const k = (far - over + room * (1 - Math.exp(-over / room))) / far;
    return { ...key, at: [x * k, z * k] };
  });
};

/** Metres apart at which two of them stand and watch a ball go out, and seconds one takes to stop. */
const BESIDE = 1.7;
const STOPS_IN = 0.3;
/** Keys closer together than this, in seconds, are a jump of the path and not a stride. */
const ONE_MOMENT = 0.01;
/**
 * The engine sends two outfielders after a ball to one and the same point. Whoever gets there second
 * leaves it to the other and pulls up beside him, on his last way there since `since`.
 */
export const leaveItTo = (actor: ActorDraft, other: ActorDraft, since: number): void => {
  const { path, segments } = actor.track;
  const { at: spot } = other.track.path[other.track.path.length - 1];
  const speedAt = (i: number): GroundPoint => {
    const [a, b] = [path[i - 1], path[i]];
    const seconds = b.t - a.t;
    if (seconds < ONE_MOMENT) return [0, 0];
    const per = Math.min(1 / seconds, FASTEST / Math.max(1e-6, distance(a.at, b.at)));
    return [(b.at[0] - a.at[0]) * per, (b.at[1] - a.at[1]) * per];
  };
  const near = (i: number): boolean =>
    path[i].t > since && distance(path[i].at, spot) < BESIDE + Math.hypot(...speedAt(i)) * STOPS_IN;
  let from = path.length;
  while (from > 1 && near(from - 1)) from -= 1;
  // Too late, or there all along.
  if (from >= path.length || path[from - 1].t <= since) return;
  const [vx, vz] = speedAt(from);
  const { t: stops, at } = path[from];
  actor.track.path = path.map((key, i) => {
    if (i <= from) return key;
    const metres = STOPS_IN * (1 - Math.exp(-(key.t - stops) / STOPS_IN));
    return { ...key, at: [at[0] + vx * metres, at[1] + vz * metres] };
  });
  // And doesn't go on running where he stands.
  const last = segments[segments.length - 1];
  const stands = stops + 4 * STOPS_IN;
  if (last.t0 < stops && last.t1 > stands) last.t1 = stands;
};

/**
 * The same way for somebody the picture has a step or two from where the engine does. They take up
 * the difference as they go, rather than run to where the engine had them first.
 */
export const setOffFrom = (way: Stop[], here: GroundPoint): Stop[] => {
  if (way.length === 0) return way;
  const [{ at: first }] = way;
  const by: GroundPoint = [here[0] - first[0], here[1] - first[1]];
  const over = 1.5 * distance(here, first);
  let gone = 0;
  return way.map(({ t, at }) => {
    gone = Math.max(gone, distance(at, first));
    const left = over ? Math.max(0, 1 - gone / over) : 0;
    return { t, at: [at[0] + by[0] * left, at[1] + by[1] * left] };
  });
};

/** Metres off, at most, that a step the wrong way is left out. */
const STEPS_BACK = 1.5;

/**
 * For whoever already stands nearer to where the way ends than it begins: they stay put until it
 * is no longer a step the wrong way, rather than walk off and have to come all the way round.
 */
export const noStepBack = (way: Stop[], from: number, here: GroundPoint): Stop[] => {
  if (way.length === 0) return way;
  const end = way[way.length - 1].at;
  const left = distance(here, end);
  let waits = true;
  return way.map((stop) => {
    if (stop.t < from) return stop;
    waits &&= distance(stop.at, end) >= left - 0.05 && distance(stop.at, here) < STEPS_BACK;
    return waits ? { t: stop.t, at: here } : stop;
  });
};

/** One pair of steps on a bag turns somebody this far, radians. More than that begins on the way. */
const ONE_PAIR = 0.6;
/** The most, radians, that the way in bends toward the throw, and over how many metres. */
const BENDS = 1.15;
const BENDS_OVER = 5.5;

/**
 * The same way to `spot` with a bend at the end of it, so that whoever takes a throw there comes
 * round to `yaw` in stride instead of spinning on the bag.
 */
export const comesRound = (way: Stop[], spot: GroundPoint, yaw: number): Stop[] => {
  const near = way.findIndex(({ at }) => distance(at, spot) < BENDS_OVER);
  if (near < 1) return way;
  const start = way[near].at;
  const reach = distance(start, spot);
  if (reach < BENDS_OVER * 0.6) return way;
  const ahead = yawToward(start, spot);
  const turn = turnBy(0, yaw - ahead, 1);
  const bend = Math.sign(turn) * Math.min(BENDS, Math.max(0, Math.abs(turn) - ONE_PAIR));
  if (!bend) return way;
  const heading = ahead + bend;
  // Through here the last stretch leaves in the old direction and comes in with the new one.
  const corner = [0, 1].map(
    (n) => spot[n] - (n ? Math.cos(heading) : Math.sin(heading)) * reach * 0.5,
  );
  return way.map((stop, n) => {
    const left = distance(stop.at, spot);
    if (n < near || left > reach) return stop;
    const k = 1 - left / reach;
    const on = (i: 0 | 1): number =>
      start[i] * (1 - k) ** 2 + corner[i] * 2 * k * (1 - k) + spot[i] * k * k;
    return { ...stop, at: [on(0), on(1)] };
  });
};

export const spotOn = (way: Stop[], t: number): GroundPoint =>
  spotAt(
    way.map((stop) => ({ ...stop, yaw: 0 })),
    t,
  );

/** Keep the fielder on the measured route through the catch. The authored
 * slide brakes before its glove marker. Playing that displacement followed by
 * the recorded skid would accelerate the fielder a second time. */
export const slideApproach = (
  actor: ActorDraft,
  way: Stop[],
  free: number,
  at: number,
  glide: number,
) => {
  const approach = actor.track.path.filter((k) => k.t < at);
  const slide = actor.track.segments.find(
    (s) => s.motion === "field_slide" && s.t0 < at && s.t1 >= at,
  );
  if (!slide || slide.t0 <= free) return approach;
  const begin = actor.where(free).at;
  const body = actor.setsOffFrom(at).at;
  const first = spotOn(way, free);
  const last = spotOn(way, at);

  // Align the pursuit with contact. On a short reaction the placement
  // change spans the first part of the slide as well, so it cannot turn
  // a single step into a sprint before takeoff.
  const transition = Math.min(at - free, Math.max(0.65, slide.t0 - free));
  // The player contacts the grass before the glove reaches the ball.
  // Start decelerating at that plant instead of sprinting while seated.
  const planted = slide.t0 + (getMotionInfo("field_slide").markers.plant ?? 0);
  const braking = Math.max(0, at - planted);
  // The offset fades at half the recorded rate at contact. Match that
  // slope on the way in so the glove placement does not cause a jolt.
  const split = 0.1;
  const arriving = distance(spotOn(way, at - split), last) / split;
  const leaving = distance(last, spotOn(way, at + split)) / split;
  const reach = distance(body, last);
  const rate = glide
    ? leaving / (2 * glide) + Math.max(0, arriving - leaving) / Math.max(reach, 0.01)
    : 0;
  const carry = (t: number): GroundPoint => {
    const step = actor.where(t).at;
    const here = actor.setsOffFrom(t).at;
    const now = spotOn(way, t);
    const u = Math.min(1, (t - free) / transition);
    const blend = u * u * (3 - 2 * u);
    const before = Math.min(braking, at - t);
    const extra = braking ? before * rate * (1 - before / (2 * braking)) : 0;
    const offset = (i: 0 | 1) =>
      now[i] +
      (begin[i] - first[i]) * (1 - blend) +
      (body[i] - last[i]) * blend * (1 + extra) -
      (here[i] - step[i]);
    return [offset(0), offset(1)];
  };
  // Sample against the unmodified path before installing the corrected keys.
  const keys = approach.map((key) => (key.t > free ? { ...key, at: carry(key.t) } : key));
  for (let i = 1; i < (at - slide.t0) * TICKS; i++) {
    const t = slide.t0 + i / TICKS;
    if (at - t > 1e-6 && !approach.some((k) => Math.abs(k.t - t) < 1e-6))
      keys.push({ t, at: carry(t), yaw: actor.where(t).yaw });
  }
  return keys.sort((a, b) => a.t - b.t);
};

/** First and last sample of every run, with short stops left out. */
const runsIn = (way: Stop[]): [number, number][] => {
  const runs: [number, number][] = [];
  for (let i = 1; i < way.length; i++) {
    const speed = distance(way[i - 1].at, way[i].at) / (way[i].t - way[i - 1].t);
    if (speed < STANDS) continue;
    const last = runs[runs.length - 1];
    if (last && i - 1 - last[1] < PAUSE) last[1] = i;
    else runs.push([i - 1, i]);
  }
  return runs;
};

const farthest = (way: Stop[], [start, stop]: [number, number]): number =>
  Math.max(...way.slice(start, stop + 1).map(({ at }) => distance(at, way[start].at)));

interface Follow {
  /** Free from here on, and has to be there by then. */
  from: number;
  until?: number;
  /** Where to end up instead of the exact spot. */
  spot?: GroundPoint;
  yaw?: number;
  then?: MotionName;
  /** Metres a second they can keep up over a longer way. */
  pace?: number;
  /** Preserve short plants even when the player resumes moving immediately. */
  brakeAtTurns?: boolean;
}

/** Someone goes where the engine sent them, when it did. */
export const follow = (
  actor: Pick<ActorDraft, "go" | "setsOffFrom" | "followed"> & {
    track: Pick<ActorDraft["track"], "role" | "segments">;
  },
  way: Stop[],
  {
    from,
    until = Infinity,
    spot,
    yaw,
    then,
    pace = FASTEST,
    brakeAtTurns = then === "field_ready",
  }: Follow,
): void => {
  const part = way.filter(({ t }) => t >= from && t <= until);
  const go = (move: Parameters<ActorDraft["go"]>[0]) => {
    actor.go(move);
    if (actor.track.role !== "batter" && !actor.track.role.startsWith("runner_")) return;
    // go can turn first or stay put. Suppress the separate sidestep only
    // while a recorded run is actually carrying the runner along the path.
    const run = actor.track.segments.findLast(
      (s) => s.t0 >= move.t0 && s.t1 === move.t1 && isLocomotion(s.motion),
    );
    if (run) (actor.followed ??= []).push({ from: run.t0, until: run.t1 });
  };
  // On a relay or a tag-up, a plant before a reversal can last less than
  // a normal pause. Keep ordinary hesitations in stride.
  const runs: [number, number][] = [];
  for (const [start, stop] of runsIn(part)) {
    if (farthest(part, [start, stop]) <= WORTH_IT) continue;
    let begin = start;
    if (brakeAtTurns) {
      for (let i = start + APART; i + APART <= stop; i++) {
        const { at, t } = part[i];
        const next = part[i + 1];
        if (distance(at, next.at) >= STANDS * (next.t - t)) continue;
        const before = part[i - APART].at;
        const after = part[i + APART].at;
        const incoming = distance(before, at);
        const outgoing = distance(after, at);
        if (Math.min(incoming, outgoing) < 0.25) continue;
        const dot =
          (before[0] - at[0]) * (after[0] - at[0]) + (before[1] - at[1]) * (after[1] - at[1]);
        // A reversal can veer slightly off the original line. Stay within
        // 30 degrees of straight back so ordinary cuts remain in stride.
        if (dot <= Math.cos(Math.PI / 6) * incoming * outgoing) continue;
        runs.push([begin, i]);
        begin = i + 1;
        i += APART;
      }
    }
    runs.push([begin, stop]);
  }
  let free = from;
  runs.forEach(([start, stop], i) => {
    const last = i === runs.length - 1;
    const end = part[stop];
    const via = part.filter((_, n) => n > start && n < stop && (n - start) % APART === 0);
    const before = via[via.length - 1]?.at ?? part[start].at;
    const metres = distance(before, end.at);
    // Whoever is still on the move when the engine stopped looking needs a few steps to stop.
    const running = last && !spot && until === Infinity && stop === part.length - 1 && metres > 0.4;
    const on = running ? PULLS_UP.metres / metres : 0;
    const stops = offTheFence([
      end.at[0] + (end.at[0] - before[0]) * on,
      end.at[1] + (end.at[1] - before[1]) * on,
    ]);
    const spots = [...via.map(({ at }) => at), last && spot ? spot : stops];
    const t0 = Math.max(free, part[start].t);
    const here = actor.setsOffFrom(t0).at;
    const long = spots.reduce((sum, at, n) => sum + distance(n ? spots[n - 1] : here, at), 0);
    const natural = Math.max(
      end.t + (running ? PULLS_UP.seconds : 0),
      t0 + long / pace + GETS_GOING,
    );
    free = Math.min(until, natural);
    if (free > t0 + 0.1) go({ t0, t1: free, via: spots, ...(last && { yaw, then }) });
  });
  if (runs.length || !spot || until === Infinity) return;
  // Only a step or two away.
  const metres = distance(actor.setsOffFrom(from).at, spot);
  const t0 = Math.max(from, until - metres / 3 - 0.8);
  if (metres > 0.25 && until - t0 > 0.2) go({ t0, t1: until, via: [spot], yaw, then });
};

/** Fielders go where the engine sent them after a ball that nobody caught. */
export const chaseFoul = (
  draft: ScriptDraft,
  { track, contactAt }: { track: Track; contactAt: number },
): void => {
  for (const role of DEFENSIVE_POSITIONS) {
    const actor = draft.get(role);
    const way = wayOf(track, actor.track.playerId, contactAt);
    const own = role === "1B" ? setOffFrom(way, actor.where(contactAt).at) : way;
    follow(actor, own, { from: contactAt });
  }
};
