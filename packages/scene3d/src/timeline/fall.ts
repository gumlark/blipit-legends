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
import { type Fall, fallAt, KEPT, letFall, type Limb, type Rapier } from "../physics/gearFall";
import { limbsOf } from "./limbs";
import type { ActorTrack, Headgear, Lying } from "./types";
import { type Gear, inHand, onHim, type Placed } from "./worn";

/**
 * How something falls off a head or leaves a hand. Rapier works it out once, a little at a time,
 * and what comes out is written down, so that a replay shows the same. A game that is opened again and
 * the highlights build a play without what came before it, and then it can come to rest elsewhere.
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
  hockey: { up: 0, tip: 0, side: 0, skull: 0.063, slips: 0 },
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

const release = (
  track: ActorTrack,
  { a, b, how }: Record<"a" | "b", Placed> & { how: Loosened },
) => {
  const { toward } = track.headgear!.thrown!;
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

/** Off a head it goes no higher than this above where it sat, metres. */
const HIGHEST = 0.07;
/** Nor is it knocked off faster than this, m/s, in its first seconds. Later the air holds it back. */
const FASTEST = 4.5;
const KNOCKED = 0.3;
/** Seconds in which it has left him. */
const GONE = 0.9;
/** Metres from where it sat by which it has left him. */
const LEFT = 0.4;
/** How badly the beginning of a fall looks: 0 is fine. */
const faults = (way: readonly number[], limbs: Work["limbs"]): number => {
  let worst = 0;
  let past: Vec3 | null = null;
  // The head is known at every second picture.
  for (let picture = 0; picture <= GONE * KEPT; picture += 4) {
    const s = picture / KEPT;
    const { at } = fallAt(way, s);
    worst = Math.max(worst, (at[1] - way[1] - HIGHEST) * 10);
    const own = sub(at, limbs(s)[0].from);
    if (past && s < KNOCKED) worst = Math.max(worst, (length(sub(own, past)) * KEPT) / 4 - FASTEST);
    past = own;
  }
  return worst + 20 * Math.max(0, LEFT - length(past!));
};

/** What is looked up more than once, because it takes a while to work out. */
const remembered = <T>(find: (seconds: number) => T): ((seconds: number) => T) => {
  const known = new Map<number, T>();
  return (seconds) => {
    if (!known.has(seconds)) known.set(seconds, find(seconds));
    return known.get(seconds)!;
  };
};

interface Work {
  run: Generator<readonly number[], Fall>;
  how: Loosened;
  /** The same man in every try. */
  limbs: (seconds: number) => readonly Limb[];
  /** How many have been tried, and the best of them so far. */
  tried: number;
  best?: { how: Loosened; faults: number };
  settled: boolean;
  fall?: Fall;
  rests?: Lying;
}
const works = new WeakMap<Headgear, Work>();

/** The whole of one try, in small bites from the start. */
function* letGo(track: ActorTrack, how: Loosened, limbs: Work["limbs"]): Work["run"] {
  const { equipment, physique, headgear } = track;
  const { t } = headgear!.thrown!;
  const earlier = before(track, t - MOMENT, how);
  yield [];
  const from = before(track, t - 1e-4, how);
  yield [];
  return yield* letFall(rapier!, {
    gear: equipment.head,
    mirrored: equipment.earFlap === "r",
    size: physique.height,
    from,
    ...release(track, { a: earlier, b: from, how }),
    limbs,
  });
}

/** One that begins badly is given up, and the next one tried, or the best one taken after all. */
const judge = (track: ActorTrack, work: Work, way: readonly number[]): void => {
  const wrong = faults(way, work.limbs);
  if (!work.best || wrong < work.best.faults) work.best = { how: work.how, faults: wrong };
  work.tried += 1;
  work.settled = wrong <= 0;
  if (work.settled) return;
  work.run.return({ way: [] });
  work.settled = work.tried >= TRIES;
  const how = work.settled ? work.best.how : varied(LOOSE[track.equipment.head], work.tried);
  Object.assign(work, { how, run: letGo(track, how, work.limbs) });
};

/** Goes on with it until it is done or the time is up. Says whether it is done. */
export const workOnFall = (track: ActorTrack, milliseconds = Infinity): boolean => {
  const { headgear } = track;
  if (!headgear?.thrown || !rapier) return true;
  let work = works.get(headgear);
  if (!work) {
    // What a hand throws goes where it was thrown.
    const settled = isThrown(headgear);
    const { t } = headgear.thrown;
    const { head } = track.equipment;
    const limbs = remembered((seconds) => limbsOf(track, t + seconds, LOOSE[head].skull));
    const how = LOOSE[head];
    work = { tried: 0, settled, limbs, how, run: letGo(track, how, limbs) };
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
