import type { GroundPoint } from "../field/geometry";
import { isOnDirt } from "../field/surface";
import { solePoint } from "../motion/reach";
import type { Side } from "../motion/skeleton";
import { bodyAt, footfallsIn, sampleRoot, toWorld, travelTable } from "./sampling";
import type { ActorTrack } from "./types";

/** One foot on the ground, from landing to lifting, during a walk, a jog or a run. */
export interface FootPush {
  side: Side;
  /** Seconds of the play. */
  lands: number;
  lifts: number;
  /** Where the ball of the foot is, metres. It stays there from landing to lifting. */
  at: GroundPoint;
  /**
   * What the cleats do to the ground along x and z, newtons, on average while they are on it. It
   * points backward when he speeds up, forward when he stops, and outward in a turn.
   */
  force: GroundPoint;
  /** How hard he stands on it at the same time, newtons. */
  load: number;
  /** What he weighs. */
  kg: number;
  dirt: boolean;
}

const GRAVITY = 9.81;
/** Kilograms of someone whose weight isn't known. */
const AVERAGE = 90;
/**
 * The most a cleat can push along the ground, as a share of the load on it. Loose dirt gives way
 * sooner than turf that holds the spikes. Estimates: the skid of a uniform is 0.4 and 0.45.
 */
export const CLEAT_GRIP = { dirt: 0.75, grass: 0.95 };

/** The path changes speed at its keys, so over a stretch wide enough to smooth its corners. */
const velocity = (track: ActorTrack, t: number): GroundPoint => {
  const [a, b] = [sampleRoot(track, t - 0.04).at, sampleRoot(track, t + 0.04).at];
  return [(b[0] - a[0]) / 0.08, (b[1] - a[1]) / 0.08];
};

/** Seconds at which he has come this far. The path is straight between its keys. */
const whenAt = ({ path }: ActorTrack, table: readonly number[], metres: number): number => {
  const i = table.findIndex((d) => d >= metres);
  if (i < 0) return path[path.length - 1].t;
  if (i === 0) return path[0].t;
  const k = (metres - table[i - 1]) / Math.max(1e-6, table[i] - table[i - 1]);
  return path[i - 1].t + (path[i].t - path[i - 1].t) * Math.min(1, Math.max(0, k));
};

const pushesOf = (track: ActorTrack): FootPush[] => {
  const table = travelTable(track);
  const scale = track.physique.height;
  const kg = track.movement?.massKg ?? AVERAGE;
  const pushes: FootPush[] = [];
  for (const { from, until, falls } of footfallsIn(track)) {
    const when = (metres: number) =>
      Math.min(until, Math.max(from, whenAt(track, table, metres * scale)));
    for (const [n, { at, contact, side }] of falls.entries()) {
      const next = falls[n + 1];
      if (!next) break;
      const lands = when(at);
      const lifts = when(at + contact);
      const step = when(next.at) - lands;
      if (lifts - lands < 0.02 || step < 0.02) continue;
      const mid = (lands + lifts) / 2;
      const [x, , z] = toWorld(sampleRoot(track, mid), scale, solePoint(bodyAt(track, mid), side));
      const [before, after] = [velocity(track, lands), velocity(track, lands + step)];
      // In the air nothing pushes, so the foot has to do it all while it is down.
      const contactTime = Math.min(lifts - lands, step);
      const load = (kg * GRAVITY * step) / contactTime;
      const dirt = isOnDirt([x, z]);
      const [fx, fz] = [0, 1].map((i) => (-kg * (after[i] - before[i])) / contactTime);
      const most = load * CLEAT_GRIP[dirt ? "dirt" : "grass"];
      const held = Math.min(1, most / Math.max(1e-6, Math.hypot(fx, fz)));
      pushes.push({
        side,
        lands,
        lifts,
        at: [x, z],
        force: [fx * held, fz * held],
        load,
        kg,
        dirt,
      });
    }
  }
  return pushes;
};

const known = new WeakMap<ActorTrack, FootPush[]>();
/** Every footstep of a play with its push, in order. Worked out once for each player. */
export const footPushes = (track: ActorTrack): readonly FootPush[] => {
  let pushes = known.get(track);
  if (!pushes) known.set(track, (pushes = pushesOf(track)));
  return pushes;
};
