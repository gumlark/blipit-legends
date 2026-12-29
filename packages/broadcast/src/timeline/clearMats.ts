import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance } from "@blipit/scene3d/field/geometry";
import { MAT_BEHIND, MAT_LENGTH, MAT_WIDTH, matSpread } from "@blipit/scene3d/field/groundCare";
import type { ActorTrack, PathKey } from "@blipit/scene3d/timeline/types";

import { isBelow, stepAside } from "./dugoutWay";
import { headingChange, spotAt } from "./keepApart";

/**
 * Whoever drags a mat keeps himself, the mat and its ropes clear of everybody. The mat comes the
 * way he came, so he has to have gone round people a moment before it gets there. Leaning away from
 * one person at a time runs him into the next, so the whole way is found at once: how far to the
 * side of his usual line he is at each moment, with as little detour as will do.
 */

/** From the middle of somebody to the edge of a mat that just misses their feet, metres. */
const FEET = 0.35;
/** Room to spare beyond that. */
const SPARE = 0.1;
/** Metres in front of the middle of a mat up to which the ropes are beside it, not a person. */
const ROPES = 1.4;

/** Seconds between two moments at which the way can change, and metres between two lines beside it. */
const STEP = 0.15;
const LINE = 0.2;
/** Lines to either side: up to 3 m. He crosses two of them at most in a step. */
const LINES = 15;
const WIDTH = 2 * LINES + 1;
/** Steps before he meets the first of them from which he may leave his line. */
const LEAD = 20;
/** Metres from middle to middle that he keeps from people. */
const ROOM = 1.05;
/** Whoever is farther from his usual line than this doesn't matter to him, metres. */
const NEARBY = 5.5;
/** A mat, seen by somebody else's mat: metres from its middle. */
const MAT_REACH = 0.8;
/** What a metre too close costs, beside a metre's detour and a change of line. */
const TOO_CLOSE = 400;
const DETOUR = 0.05;
const CHANGE = 0.12;
/** Metres a second he can manage with a mat, and what each more costs him in a step. */
const FASTEST = 5.5;
const TOO_FAST = 150;
/** Seconds over which his turns are rounded off. */
const ROUNDS_OFF = 0.3;

/** Where a path was `metres` ago, and when. */
const behind = (
  path: readonly PathKey[],
  t: number,
  metres: number,
): { at: GroundPoint; t: number } => {
  let [at, when, left] = [spotAt(path, t), t, metres];
  for (let i = path.findLastIndex((key) => key.t < t); i >= 0; i--) {
    const key = path[i];
    const step = Math.hypot(at[0] - key.at[0], at[1] - key.at[1]);
    if (step >= left) {
      const k = left / Math.max(1e-6, step);
      const [x, z] = [at[0] + (key.at[0] - at[0]) * k, at[1] + (key.at[1] - at[1]) * k];
      return { at: [x, z], t: when + (key.t - when) * k };
    }
    [at, when, left] = [key.at, key.t, left - step];
  }
  return { at, t: when };
};

export interface MatMeeting {
  /** Metres they would have to be farther to the side. */
  deep: number;
}

/** Whether somebody stands on a mat or in its ropes. */
export const onMat = (
  path: readonly PathKey[],
  person: GroundPoint,
  { t, room = FEET }: { t: number; room?: number },
): MatMeeting | null => {
  const me = spotAt(path, t);
  if (Math.hypot(person[0] - me[0], person[1] - me[1]) > MAT_BEHIND + MAT_LENGTH + 1) return null;
  const { at } = behind(path, t, MAT_BEHIND);
  const { at: bar } = behind(path, t, MAT_BEHIND - MAT_LENGTH / 2);
  const [dx, dz] = [bar[0] - at[0], bar[1] - at[1]];
  const long = Math.hypot(dx, dz);
  if (long < 0.05) return null;
  const [ux, uz] = [dx / long, dz / long];
  const [rx, rz] = [person[0] - at[0], person[1] - at[1]];
  const along = rx * ux + rz * uz;
  const across = rx * uz - rz * ux;
  if (along < -MAT_LENGTH / 2 - room || along > ROPES) return null;
  // The ropes come together in his hand.
  const taper = 1 - Math.max(0, along - MAT_LENGTH / 2) / (MAT_BEHIND - MAT_LENGTH / 2);
  const deep = (MAT_WIDTH / 2) * matSpread(at) * taper + room - Math.abs(across);
  if (deep <= 0) return null;
  return { deep };
};

/** Seconds between two samples of somebody's way. */
const SAMPLE = 0.05;
/** Somebody's way, or that of the mat behind them, as x and z one after the other. */
interface Followed {
  samples: Float64Array;
  /** Metres it reaches from its middle. */
  reach: number;
  visible: readonly [number, number];
  /** One of the crew, or his mat. */
  pulls: boolean;
}

const drags = ({ equipment }: ActorTrack): boolean => equipment.tool === "mat";

/** Looking up a path over and over takes long, and most ways never change between two tries. */
const followed = new WeakMap<readonly PathKey[], Followed[]>();

/** Everything about somebody that can be in the way. */
const follow = (track: ActorTrack): Followed[] => {
  const known = followed.get(track.path);
  if (known) return known;
  const { path, visible } = track;
  const count = Math.max(2, Math.ceil(path[path.length - 1].t / SAMPLE) + 2);
  const sampled = (reach: number, spot: (t: number) => GroundPoint): Followed => {
    const samples = new Float64Array(count * 2);
    for (let i = 0; i < count; i++) samples.set(spot(i * SAMPLE), 2 * i);
    return { samples, reach, visible, pulls: drags(track) };
  };
  const made = [sampled(0, (t) => spotAt(path, t))];
  if (drags(track)) made.push(sampled(MAT_REACH, (t) => behind(path, t, MAT_BEHIND).at));
  followed.set(path, made);
  return made;
};

/** The parts of him and his load that pass a spot, and how many metres behind him each comes. */
const LOAD: readonly { back: number; room: (spread: number) => number }[] = [
  { back: 0, room: () => ROOM },
  { back: 1.1, room: (spread) => (MAT_WIDTH / 4) * spread + FEET + SPARE },
  ...[-0.4, 0.4].map((from) => ({
    back: MAT_BEHIND + from,
    room: (spread: number) => (MAT_WIDTH / 2) * spread + FEET + SPARE,
  })),
];

/** Moments about a step at which to look, so that nobody slips by unseen. */
const BETWEEN = [-STEP / 3, 0, STEP / 3];

/** Somebody by one part of him and his load, moved to where he is at a step. */
interface Passing {
  x: number;
  z: number;
  /** Metres they need between them. */
  room: number;
}

const tooClose = (things: readonly Passing[], x: number, z: number): number => {
  let total = 0;
  for (const one of things) {
    const dx = one.x - x;
    const dz = one.z - z;
    const away = dx * dx + dz * dz;
    if (away < one.room * one.room) total += TOO_CLOSE * (one.room - Math.sqrt(away));
  }
  return total;
};

/** A moment on his way: where each line beside it is, how fast he may be, and who comes by. */
interface Row {
  xs: readonly number[];
  zs: readonly number[];
  pace: number;
  things: readonly Passing[];
}

/**
 * The cheapest way from his usual line back to it, as the line he is on in each row. This runs
 * while a game is on, so it makes no garbage.
 */
const cheapestWay = (
  rows: readonly Row[],
  atMost: number,
): { trouble: number; lines: readonly number[] } => {
  let costs = new Float64Array(WIDTH).fill(Infinity);
  let next = new Float64Array(WIDTH);
  costs[LINES] = 0;
  const came = new Int16Array(rows.length * WIDTH);
  for (let i = 1; i < rows.length; i++) {
    const { xs, zs, pace, things } = rows[i];
    const before = rows[i - 1];
    let least = Infinity;
    for (let line = 0; line < WIDTH; line++) {
      let total = Infinity;
      for (let from = Math.max(0, line - 2); from <= Math.min(WIDTH - 1, line + 2); from++) {
        if (costs[from] === Infinity) continue;
        const dx = xs[line] - before.xs[from];
        const dz = zs[line] - before.zs[from];
        const over = Math.sqrt(dx * dx + dz * dz) / STEP - pace;
        const one = costs[from] + Math.abs(line - from) * CHANGE + (over > 0 ? TOO_FAST * over : 0);
        if (one >= total) continue;
        total = one;
        came[i * WIDTH + line] = from;
      }
      const metres = (line - LINES) * LINE;
      if (total < Infinity)
        total += DETOUR * metres * metres + tooClose(things, xs[line], zs[line]);
      next[line] = total;
      least = Math.min(least, total);
    }
    if (least > atMost) return { trouble: Infinity, lines: [] };
    [costs, next] = [next, costs];
  }
  const lines = new Array<number>(rows.length).fill(LINES);
  for (let i = rows.length - 1; i > 0; i--) lines[i - 1] = came[i * WIDTH + lines[i]];
  return { trouble: costs[LINES], lines };
};

/**
 * Sends one person with a mat round everybody else between two moments. Returns how hard that was,
 * or gives up once it is harder than `atMost`.
 */
const goRound = (
  track: ActorTrack,
  others: readonly ActorTrack[],
  [from, to]: readonly [number, number],
  atMost: number,
): number => {
  const usual = track.path;
  const count = Math.ceil((to - from) / STEP) + 1;
  if (count < 4) return 0;
  const timeOf = (i: number): number => Math.min(to, from + i * STEP);
  const spots = Array.from({ length: count }, (_, i) => spotAt(usual, timeOf(i)));
  const across = spots.map((_, i): GroundPoint => {
    const [a, b] = [spots[Math.max(0, i - 1)], spots[Math.min(count - 1, i + 1)]];
    const [x, z] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(x, z);
    return long < 1e-3 ? [0, 0] : [-z / long, x / long];
  });
  const beside = (i: number, metres: number): GroundPoint => {
    const [at, [x, z]] = [spots[i], across[i]];
    return stepAside(at, [at[0] + x * metres, at[1] + z * metres], at[0] > 0 ? 1 : 0, {
      mindsRail: false,
    });
  };
  const reached = spots.reduce<number[]>((metres, at, i) => {
    metres.push(i ? metres[i - 1] + distance(at, spots[i - 1]) : 0);
    return metres;
  }, []);
  /** When something `back` metres behind him comes by where he is at a step. */
  const passedAt = (i: number, back: number): number => {
    const goal = reached[i] + back;
    let k = i;
    while (k < count - 1 && reached[k + 1] < goal) k += 1;
    if (k >= count - 1) return to;
    const share = (goal - reached[k]) / Math.max(1e-6, reached[k + 1] - reached[k]);
    return Math.min(to, timeOf(k) + share * STEP);
  };
  // Most people are nowhere near for most of the way. The crew come out close behind each other.
  const about = others.flatMap(follow);
  const below = spots.map((at) => isBelow(at, at[0] > 0 ? 1 : 0));
  const close = spots.map(([x, z], i) => {
    const t = timeOf(i);
    return about.filter(({ samples, visible, pulls }) => {
      if (pulls && below[i]) return false;
      if (t < visible[0] - 1 || t > visible[1] + 1) return false;
      const k = 2 * Math.min(samples.length / 2 - 1, Math.round(t / SAMPLE));
      return Math.hypot(samples[k] - x, samples[k + 1] - z) < NEARBY + MAT_BEHIND;
    });
  });
  // People run past in less than a step, so the moments in between count as well.
  const passing = (i: number): Passing[] => {
    const all: Passing[] = [];
    const spread = matSpread(spots[i]);
    for (const by of BETWEEN) {
      const later = spotAt(usual, timeOf(i) + by);
      for (const { back, room } of LOAD) {
        const t = passedAt(i, back) + by;
        const wide = room(spread);
        for (const { samples, reach, visible } of close[
          Math.min(count - 1, Math.round((t - from) / STEP))
        ] ?? []) {
          if (t < visible[0] || t > visible[1]) continue;
          const last = samples.length / 2 - 2;
          const at = Math.max(0, t / SAMPLE);
          const k = 2 * Math.min(last, Math.floor(at));
          const share = Math.min(1, at - k / 2);
          const x = samples[k] + (samples[k + 2] - samples[k]) * share - later[0] + spots[i][0];
          const z =
            samples[k + 1] + (samples[k + 3] - samples[k + 1]) * share - later[1] + spots[i][1];
          const near = wide + reach;
          if (Math.hypot(x - spots[i][0], z - spots[i][1]) < near + LINES * LINE)
            all.push({ x, z, room: near });
        }
      }
    }
    return all;
  };
  const things = spots.map((_, i) => (i ? passing(i) : []));
  const blocked = things.map((all, i) => tooClose(all, spots[i][0], spots[i][1]) > 0);
  if (!blocked.includes(true)) return 0;
  // He has his usual line until shortly before the first of them, and after the last.
  const first = Math.max(0, blocked.indexOf(true) - LEAD);
  const last = Math.min(count - 1, blocked.lastIndexOf(true) + LEAD);
  const rows = spots.slice(first, last + 1).map((at, row): Row => {
    const i = first + row;
    const places = Array.from({ length: WIDTH }, (_, line) => beside(i, (line - LINES) * LINE));
    return {
      xs: places.map(([x]) => x),
      zs: places.map(([, z]) => z),
      pace: Math.max(FASTEST, i ? distance(at, spots[i - 1]) / STEP : 0),
      things: things[i],
    };
  });
  const { trouble, lines } = cheapestWay(rows, atMost);
  if (trouble === Infinity) return trouble;
  const aside = new Array<number>(count).fill(0);
  lines.forEach((line, row) => (aside[first + row] = (line - LINES) * LINE));
  const asideAt = (t: number): number => {
    const i = Math.max(0, Math.min(count - 1.001, (t - from) / STEP));
    const k = i - Math.floor(i);
    return aside[Math.floor(i)] * (1 - k) + aside[Math.floor(i) + 1] * k;
  };
  const rounded = (t: number): number => {
    // As far to either side as there is, so that he still begins and ends on his line.
    const wide = Math.min(ROUNDS_OFF, t - from, to - t);
    if (wide <= 0) return 0;
    const shares = [-1, -0.5, 0, 0.5, 1].map((k) => asideAt(t + k * wide));
    return (shares[0] + shares[4] + 2 * (shares[1] + shares[3]) + 2 * shares[2]) / 8;
  };
  const moved = usual.map(({ at, t }): GroundPoint => {
    if (t <= from || t >= to) return at;
    const metres = rounded(t);
    if (Math.abs(metres) < 1e-3) return at;
    const i = Math.max(0, Math.min(count - 1.001, (t - from) / STEP));
    const [a, b] = [across[Math.floor(i)], across[Math.floor(i) + 1]];
    const k = i - Math.floor(i);
    const [x, z] = [a[0] * (1 - k) + b[0] * k, a[1] * (1 - k) + b[1] * k];
    return stepAside(at, [at[0] + x * metres, at[1] + z * metres], at[0] > 0 ? 1 : 0, {
      mindsRail: false,
    });
  });
  track.path = usual.map((key, i) => {
    if (i === 0 || i === usual.length - 1 || key.yaw === undefined) return { ...key, at: moved[i] };
    const ways = [
      [usual[i - 1].at, usual[i + 1].at],
      [moved[i - 1], moved[i + 1]],
    ] as const;
    return { ...key, at: moved[i], yaw: key.yaw + headingChange(...ways) };
  });
  return trouble;
};

/**
 * Everybody with a mat finds a way round all who have no mat, and round those who went before.
 * Returns how hard it was: far above 0 when somebody still gets too close. A try that gets harder
 * than `atMost` ends there, with infinity.
 */
export const clearMats = (
  people: Iterable<ActorTrack>,
  until: number,
  atMost = Infinity,
): number => {
  const all = [...people];
  const settled = all.filter((track) => !drags(track));
  let trouble = 0;
  for (const track of all.filter(drags)) {
    const span = [Math.max(0, track.visible[0]), Math.min(until, track.visible[1])] as const;
    trouble += goRound(track, settled, span, atMost - trouble);
    if (trouble === Infinity) break;
    settled.push(track);
  }
  return trouble;
};
