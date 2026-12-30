import type { Vec3 } from "../field/geometry";
import { groundHeight } from "../field/ground";
import {
  add,
  axisAngle,
  conjugate,
  length,
  multiply,
  rotate,
  scale,
  smooth,
  sub,
} from "../motion/vec";
import { type Fall, fallAt, KEPT, letFall, type Rapier } from "../physics/gearFall";
import { limbsOf } from "./limbs";
import type { ActorTrack, Headgear, Lying } from "./types";
import { type Gear, inHand, onHim, type Placed } from "./worn";

/**
 * How something falls off a head or leaves a hand. Rapier works it out once, a little at a time,
 * and what comes out is written down, so that a replay and a reopened game show the same.
 */

let rapier: Rapier | null = null;
/** Hands in Rapier, already started. Before that nothing comes off anybody's head. */
export const handInRapier = (started: Rapier | null): void => {
  rapier = started;
};
export const canFall = (): boolean => rapier !== null;

/** Seconds in which it works itself loose on the head before it goes. */
export const LOOSENS = 0.22;
interface Loosened {
  /** Metres that it has crept up, and radians that its front has tipped up and to a side. */
  up: number;
  tip: number;
  side: number;
  /** How large the head under it is, metres, and how fast he slips out from under it, m/s. */
  skull: number;
  slips: number;
}
const LOOSE: Readonly<Record<Gear, Loosened>> = {
  cap: { up: 0.012, tip: 0.4, side: 0.06, skull: 0.069, slips: 0 },
  helmet: { up: 0.01, tip: 0.3, side: 0.08, skull: 0.063, slips: 0.1 },
  mask: { up: 0, tip: 0, side: 0, skull: 0.063, slips: 0 },
};
/** Every try is a little different, until one falls as it should. */
const TRIES = 5;
const varied = ({ up, tip, side, skull, slips }: Loosened, n: number): Loosened => ({
  up,
  tip: tip * (1 + 0.08 * n),
  side: side * (n % 2 ? -1 - n / 2 : 1 + n / 2),
  skull,
  slips: slips + 0.25 * n,
});

/** It turns about its back rim, which stays on the head. */
const loosened = (gear: Gear, share: number, { up, tip, side }: Loosened): Placed => {
  const turn = multiply(axisAngle([0, 0, 1], side * share), axisAngle([1, 0, 0], -tip * share));
  const rim: Vec3 = gear === "cap" ? [0, -0.03, -0.12] : [0, -0.02, -0.14];
  return { at: add(sub(rim, rotate(turn, rim)), [0, up * share, 0]), turn };
};

const isThrown = ({ taken }: Headgear): boolean => taken !== undefined;

/** Where it is just before it goes. */
const before = (track: ActorTrack, t: number, how: Loosened): Placed => {
  const { headgear, equipment } = track;
  if (isThrown(headgear!)) return inHand(track, t, equipment.head);
  const share = smooth((t - headgear!.thrown!.t + LOOSENS) / LOOSENS);
  return onHim(track, t, equipment.head, loosened(equipment.head, share, how));
};

/** Seconds over which the speed of a head or a hand is measured. */
const MOMENT = 0.02;
/** A flick of the wrist gives a mask this much way up, m/s, and no more. */
const FLICK = 0.8;
const GRAVITY = 9.81;

const release = (track: ActorTrack, how: Loosened) => {
  const { t, toward } = track.headgear!.thrown!;
  const [a, b] = [before(track, t - MOMENT, how), before(track, t - 1e-4, how)];
  const [x, y, z, w] = multiply(b.turn, conjugate(a.turn));
  const spin = scale([x, y, z], (2 * Math.sign(w || 1)) / MOMENT);
  const velocity = scale(sub(b.at, a.at), 1 / MOMENT);
  if (!toward) {
    // Backwards, against his own way.
    const speed = Math.max(1e-6, Math.hypot(velocity[0], velocity[2]));
    const slips = scale([velocity[0], 0, velocity[2]], -how.slips / speed);
    return { velocity: add(velocity, slips), spin };
  }
  // Thrown: along with the arm's own movement, so that it comes down where he wants it.
  const up = Math.min(FLICK, velocity[1]);
  const high = Math.max(0.2, b.at[1] - groundHeight(...toward));
  const seconds = (up + Math.sqrt(up * up + 2 * GRAVITY * high)) / GRAVITY;
  const way = [toward[0] - b.at[0], toward[1] - b.at[2]].map((d) => (0.85 * d) / seconds);
  return { velocity: [way[0], up, way[1]] as Vec3, spin };
};

/** Off a head it goes no higher than this above where it sat, metres, and no faster past him, m/s. */
const HIGHEST = 0.07;
const FASTEST = 4.5;
/** Seconds in which it has left him. */
const GONE = 0.9;
/** Metres from where it sat by which it has left him. */
const LEFT = 0.4;
/** How badly the beginning of a fall looks: 0 is fine. */
const faults = (track: ActorTrack, way: readonly number[]): number => {
  const { t } = track.headgear!.thrown!;
  const { head } = track.equipment;
  let worst = 0;
  let past: Vec3 | null = null;
  for (let s = 0; s <= GONE; s += 0.05) {
    const { at } = fallAt(way, s);
    worst = Math.max(worst, (at[1] - way[1] - HIGHEST) * 10);
    const own = sub(at, onHim(track, t + s, head).at);
    if (past) worst = Math.max(worst, length(sub(own, past)) / 0.05 - FASTEST);
    past = own;
  }
  return worst + 20 * Math.max(0, LEFT - length(past!));
};

interface Work {
  run: Generator<readonly number[], Fall>;
  how: Loosened;
  /** How many have been tried, and the best of them so far. */
  tried: number;
  best?: { how: Loosened; faults: number };
  settled: boolean;
  fall?: Fall;
  rests?: Lying;
}
const works = new WeakMap<Headgear, Work>();

const letGo = (track: ActorTrack, how: Loosened): Pick<Work, "run" | "how"> => {
  const { equipment, physique, headgear } = track;
  const { t } = headgear!.thrown!;
  const run = letFall(rapier!, {
    gear: equipment.head,
    mirrored: equipment.earFlap === "r",
    size: physique.height,
    from: before(track, t - 1e-4, how),
    ...release(track, how),
    limbs: (seconds) => limbsOf(track, t + seconds, how.skull),
  });
  return { run, how };
};

/** One that begins badly is given up, and the next one tried, or the best one taken after all. */
const judge = (track: ActorTrack, work: Work, way: readonly number[]): void => {
  const wrong = faults(track, way);
  if (!work.best || wrong < work.best.faults) work.best = { how: work.how, faults: wrong };
  work.tried += 1;
  work.settled = wrong <= 0;
  if (work.settled) return;
  work.run.return({ way: [] });
  work.settled = work.tried >= TRIES;
  const how = work.settled ? work.best.how : varied(LOOSE[track.equipment.head], work.tried);
  Object.assign(work, letGo(track, how));
};

/** Goes on with it until it is done or the time is up. Says whether it is done. */
export const workOnFall = (track: ActorTrack, milliseconds = Infinity): boolean => {
  const { headgear } = track;
  if (!headgear?.thrown || !rapier) return true;
  let work = works.get(headgear);
  if (!work) {
    // What a hand throws goes where it was thrown.
    const settled = isThrown(headgear);
    work = { tried: 0, settled, ...letGo(track, LOOSE[track.equipment.head]) };
    works.set(headgear, work);
  }
  const from = performance.now();
  while (!work.fall) {
    const { done, value } = work.run.next();
    if (done) work.fall = value;
    else if (!work.settled && value.length / 7 > GONE * KEPT) judge(track, work, value);
    if (performance.now() - from > milliseconds) break;
  }
  return work.fall !== undefined;
};

/** The whole of it, worked out at once if it has to be. */
const wholeFall = (track: ActorTrack): Work & { fall: Fall } => {
  workOnFall(track);
  return works.get(track.headgear!) as Work & { fall: Fall };
};

/** While it is still on the head, but no longer where it belongs. */
export const comingLoose = (track: ActorTrack, t: number): Placed =>
  before(track, t, wholeFall(track).how);

const lyingAt = ({ way, crown }: Fall, seconds: number): Lying => {
  const { at, turn, share } = fallAt(way, seconds);
  if (!crown) return { at, turn };
  const pictures = way.length / 7;
  const many = crown.length / pictures;
  const i = Math.min(pictures - 2, Math.floor(share));
  const k = share - i;
  const read = (n: number) => crown[i * many + n] * (1 - k) + crown[(i + 1) * many + n] * k;
  return { at, turn, crown: Array.from({ length: many }, (_, n) => read(n)) };
};

/** On its way down, or where it came to rest. */
export const fallenAt = (track: ActorTrack, t: number): Lying => {
  const work = wholeFall(track);
  const seconds = t - track.headgear!.thrown!.t;
  if (seconds < work.fall.way.length / 7 / KEPT) return lyingAt(work.fall, seconds);
  return (work.rests ??= lyingAt(work.fall, Infinity));
};
