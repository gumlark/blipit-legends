import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import { isLocomotion, sampleRoot, turnBy } from "@blipit/scene3d/timeline/sampling";

import type { ActorDraft } from "../actorDraft";
import { ON_THEIR_FEET, seatSpot } from "../bench";
import type { ScriptDraft } from "../scriptDraft";

/** Seconds between the moments that are looked at. */
const STEP = 0.12;
/** What two people on the move leave between them, middle to middle, in metres. */
const ROOM = 0.78;
/** Nobody is led further from their own way than this. */
const FURTHEST = 1.1;
/** Seconds it takes to step aside, and to be back in place for a slap or a stop. */
const EASE = 0.3;
/** Share of a step that is left at least when somebody is held up. With less he would step backward. */
const ONWARD = 0.1;
const ROUNDS = 30;
/** Only people who come this close to each other can end up in each other's way. */
const NEAR = ROOM + 1.3;
const TINY = 1e-4;

/** One person's way, moment by moment, in flat arrays: this runs while a game is on screen. */
interface Walk {
  /** Null for somebody at the dugout rail, who stays there. */
  actor: ActorDraft | null;
  x: Float64Array;
  z: Float64Array;
  /** 0 where someone has to be exactly there, 1 where they may give way. */
  free: Float64Array;
  /** 0 while nobody can see them. */
  seen: Uint8Array;
  dx: Float64Array;
  dz: Float64Array;
}

const plan = (actor: ActorDraft, from: number, count: number): Walk => {
  // One copy for all of it: how far somebody has come is worked out once for each copy.
  const track = { ...actor.track };
  const { segments, reaches, visible } = track;
  const numbers = () => new Float64Array(count);
  const [x, z, free] = [numbers(), numbers(), numbers()];
  const seen = new Uint8Array(count);
  const walks = segments.filter((s) => isLocomotion(s.motion));
  for (let k = 0; k < count; k += 1) {
    const t = from + k * STEP;
    [x[k], z[k]] = sampleRoot(track, t).at;
    seen[k] = visible[0] <= t && t < visible[1] ? 1 : 0;
    const walk = walks.find((s) => s.t0 <= t && t <= s.t1);
    // Before and after these moments nobody is led anywhere, so it begins and ends at nothing.
    let ease = walk ? Math.min(t - walk.t0, walk.t1 - t, k * STEP, (count - 2 - k) * STEP) : 0;
    for (const reach of reaches) ease = Math.min(ease, Math.abs(reach.t - t) - reach.ease);
    free[k] = Math.max(0, Math.min(1, ease / EASE));
  }
  return { actor, x, z, free, seen, dx: numbers(), dz: numbers() };
};

/** Metres from a place in the dugout within which somebody has that place. */
const OWN_PLACE = 0.5;

/** Somebody on their feet in the dugout, whom the bench gets later on. */
const standing = (at: GroundPoint, count: number): Walk => {
  const numbers = () => new Float64Array(count);
  return {
    actor: null,
    x: numbers().fill(at[0]),
    z: numbers().fill(at[1]),
    free: numbers(),
    seen: new Uint8Array(count).fill(1),
    dx: numbers(),
    dz: numbers(),
  };
};

/** Metres before and after somebody over which the way leads round them. */
const SWERVES = 2;
/**
 * Metres two people move past each other from one moment to the next before one begins to go round,
 * and at which he does so altogether. People who stroll along together only keep their distance.
 */
const PASSING = [0.12, 0.2] as const;

/** Two people near each other at one moment. */
interface Close {
  a: Walk;
  b: Walk;
  k: number;
}

/** Pushes two people apart at one moment, whoever is free to move. */
const part = ({ a, b, k }: Close): void => {
  const offX = (at: number): number => a.x[at] + a.dx[at] - b.x[at] - b.dx[at];
  const offZ = (at: number): number => a.z[at] + a.dz[at] - b.z[at] - b.dz[at];
  const [x, z] = [offX(k), offZ(k)];
  const metres = Math.sqrt(x * x + z * z);
  const share = a.free[k] / (a.free[k] + b.free[k]);
  const shift = (toX: number, toZ: number, by: number): void => {
    const push = (by * 0.5) / Math.sqrt(toX * toX + toZ * toZ);
    a.dx[k] += toX * push * share;
    a.dz[k] += toZ * push * share;
    b.dx[k] -= toX * push * (1 - share);
    b.dz[k] -= toZ * push * (1 - share);
  };
  const [before, next] = [Math.max(k - 1, 0), Math.min(k + 1, a.x.length - 1)];
  if (metres < 0.05)
    // On top of each other: step off to either side of the way.
    shift(a.z[k] - a.z[next] || 1, a.x[next] - a.x[k], ROOM);
  else if (metres < ROOM) shift(x, z, ROOM - metres);
  // Which way the first goes past the second.
  const wayX = (offX(next) - offX(before)) / (next - before);
  const wayZ = (offZ(next) - offZ(before)) / (next - before);
  const way = Math.sqrt(wayX * wayX + wayZ * wayZ);
  const [begins, whole] = PASSING;
  if (way <= begins) return;
  // Round to one side, begun in time: only held back before and pushed on after, he would still
  // go right through.
  const along = Math.abs(x * wayX + z * wayZ) / way;
  const aside = (x * wayZ - z * wayX) / way;
  const need = ROOM * Math.min(1, 1.5 * (1 - along / SWERVES)) - Math.abs(aside);
  if (need > 0)
    shift(
      aside < 0 ? -wayZ : wayZ,
      aside < 0 ? wayX : -wayX,
      need * Math.min(1, (way - begins) / (whole - begins)),
    );
};

/** Metres to the side and toward home that add up to this just before and behind the dugout rail. */
const RAIL = { before: 23.4, middle: 23.64, behind: 23.95 };

/** Nobody jumps sideways: each step aside is shared with the moments round it. */
const calm = ({ x: atX, z: atZ, dx, dz, free }: Walk): void => {
  const last = free.length - 1;
  let px = dx[0];
  let pz = dz[0];
  for (let k = 0; k <= last; k += 1) {
    const next = k < last ? k + 1 : k;
    const x = (px + dx[k] * 2 + dx[next]) / 4;
    const z = (pz + dz[k] * 2 + dz[next]) / 4;
    px = dx[k];
    pz = dz[k];
    if (x === 0 && z === 0) continue;
    const most = FURTHEST * free[k];
    const metres = Math.sqrt(x * x + z * z);
    const keep = metres > most ? most / metres : 1;
    dx[k] = Math.abs(x * keep) < TINY ? 0 : x * keep;
    dz[k] = Math.abs(z * keep) < TINY ? 0 : z * keep;
    // Nobody is pushed over the dugout rail, neither out nor in.
    const planned = Math.abs(atX[k]) + atZ[k];
    const outward = Math.sign(atX[k]) * dx[k] + dz[k];
    const back =
      planned > RAIL.middle
        ? Math.max(0, Math.min(planned, RAIL.behind) - planned - outward)
        : Math.min(0, Math.max(planned, RAIL.before) - planned - outward);
    dx[k] += (Math.sign(atX[k]) * back) / 2;
    dz[k] += back / 2;
  }
  // Nor pushed back along his own way faster than he comes along it.
  for (let k = 0; k < last; k += 1) {
    const [x, z] = [atX[k + 1] - atX[k], atZ[k + 1] - atZ[k]];
    const metres = Math.sqrt(x * x + z * z);
    if (metres < TINY) continue;
    const along = ((dx[k + 1] - dx[k]) * x + (dz[k + 1] - dz[k]) * z) / metres;
    const short = -(1 - ONWARD) * metres - along;
    const both = free[k] + free[k + 1];
    if (short <= 0 || both === 0) continue;
    const [first, second] = [free[k] / both, free[k + 1] / both];
    dx[k] -= (x / metres) * short * first;
    dz[k] -= (z / metres) * short * first;
    dx[k + 1] += (x / metres) * short * second;
    dz[k + 1] += (z / metres) * short * second;
  }
};

/** Everyone who comes near someone else, and when. */
const closeCalls = (walks: readonly Walk[], count: number): Close[] => {
  const close: Close[] = [];
  for (let i = 0; i < walks.length; i += 1)
    for (let j = i + 1; j < walks.length; j += 1) {
      const [a, b] = [walks[i], walks[j]];
      for (let k = 0; k < count; k += 1) {
        if (!a.seen[k] || !b.seen[k] || a.free[k] + b.free[k] === 0) continue;
        if (Math.abs(a.x[k] - b.x[k]) < NEAR && Math.abs(a.z[k] - b.z[k]) < NEAR)
          close.push({ a, b, k });
      }
    }
  return close;
};

/** Radians a second somebody turns at most while walking round others. */
const TURNS = 5;
/** Times a way is evened out. */
const SOFTER = 3;

/** Nobody turns a sharp corner on the run: the way round it is evened out a little. */
const soften = ({ actor, free }: Walk, from: number): void => {
  if (!actor) return;
  const loose = ({ t }: { t: number }): boolean => {
    const k = Math.floor((t - from) / STEP);
    return k > 0 && k + 1 < free.length && free[k] > 0.7 && free[k + 1] > 0.7;
  };
  for (let pass = 0; pass < SOFTER; pass += 1)
    actor.track.path = actor.track.path.map((key, i, path) => {
      const [before, after] = [path[i - 1], path[i + 1]];
      if (!before || !after || !loose(key)) return key;
      // Only between keys that are evenly spaced, or somebody would speed up and slow down.
      if (Math.abs(after.t + before.t - 2 * key.t) > 0.03 || after.t - before.t > 3 * STEP)
        return key;
      const mid = (n: 0 | 1): number => (before.at[n] + 2 * key.at[n] + after.at[n]) / 4;
      return { ...key, at: [mid(0), mid(1)] as GroundPoint };
    });
  // And he looks where he is going, all the way round.
  const looking = actor.track.path.map((key, i, path) => {
    const [before, after] = [path[i - 1], path[i + 1]];
    if (!before || !after || key.yaw === undefined || !loose(key)) return key;
    if (distance(before.at, after.at) < 0.12) return key;
    return { ...key, yaw: turnBy(key.yaw, yawToward(before.at, after.at), 1) };
  });
  // Nobody whips round either: each look follows from the one before, and leads to the next.
  const follow = (i: number, other: number): void => {
    const [key, near] = [looking[i], looking[other]];
    if (key?.yaw === undefined || near?.yaw === undefined || !loose(key)) return;
    const most = TURNS * Math.abs(key.t - near.t);
    const by = turnBy(near.yaw, key.yaw, 1) - near.yaw;
    if (Math.abs(by) > most) looking[i] = { ...key, yaw: near.yaw + Math.sign(by) * most };
  };
  for (let i = 1; i < looking.length; i += 1) follow(i, i - 1);
  for (let i = looking.length - 2; i >= 0; i -= 1) follow(i, i + 1);
  actor.track.path = looking;
};

/**
 * A dozen people through one gap in a rail, or in and out of the same few metres of grass: this
 * leads those who are walking round each other from `from` on. Whoever stands still or is about to
 * touch a hand stays exactly where planned.
 */
export const makeRoom = (draft: ScriptDraft, from: number): void => {
  const actors = [...draft.actors.values()].filter(({ track }) => track.team !== null);
  const until = Math.min(from + 60, Math.max(...actors.map((actor) => actor.arrival)));
  const count = Math.ceil((until - from) / STEP) + 1;
  // Whoever gets up leaves his own place empty.
  const starts = actors.map((actor) => actor.where(from).at);
  const rail = ([0, 1] as const)
    .flatMap((team) => ON_THEIR_FEET.map((seat) => seatSpot(team, seat).at))
    .filter((place) => starts.every((start) => distance(start, place) > OWN_PLACE))
    .map((place) => standing(place, count));
  const walks = [...actors.map((actor) => plan(actor, from, count)), ...rail];
  const close = closeCalls(walks, count);
  const involved = new Set(close.flatMap(({ a, b }) => [a, b]));
  for (let round = 0; round < ROUNDS; round += 1) {
    close.forEach(part);
    involved.forEach(calm);
  }
  for (const { actor, dx, dz } of involved) {
    if (!actor) continue;
    actor.track.path = actor.track.path.map((key) => {
      const place = (key.t - from) / STEP;
      const k = Math.floor(place);
      if (k < 0 || k >= count - 1) return key;
      const between = (d: Float64Array): number => d[k] + (d[k + 1] - d[k]) * (place - k);
      return { ...key, at: [key.at[0] + between(dx), key.at[1] + between(dz)] as GroundPoint };
    });
  }
  for (const walk of walks) soften(walk, from);
};
