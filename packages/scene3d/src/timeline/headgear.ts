import type { Vec3 } from "../field/geometry";
import { groundHeight } from "../field/ground";
import { headTurn, onHead } from "../motion/onHead";
import type { Quat } from "../motion/types";
import {
  add,
  addScaled,
  axisAngle,
  conjugate,
  cross,
  length,
  mix,
  multiply,
  normalize,
  rotate,
  scale,
  slerp,
  smooth,
  sub,
} from "../motion/vec";
import { type ActorFrame, handPoint, handTurn, sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

/** Where a mask or hat is that nobody wears, and which way it is turned. */
export interface Loose {
  at: Vec3;
  turn: Quat;
  /** Size of whoever it belongs to. */
  scale: number;
  /** How far the crown of a cap has given way: 0 as on a head, 1 when it hits the ground. */
  give: number;
}

export type Gear = "mask" | "helmet" | "cap";
interface GearKind {
  center: Vec3;
  down: Vec3;
  lies: number;
  /** Seconds in the air: a cap is light, and the air holds it up. */
  flies: number;
  /** Share of the way that it slides, and how high it hops, metres. */
  slid: number;
  hop: number;
}
/**
 * The middle of each on the reference body, about which it turns, and how it lies: which way is
 * down, and how many metres to the ground. A mask lies on its padding, and a helmet on its rim,
 * tilted by the flap over the left ear. A cap lies on its brim and the edge of its crown.
 */
export const GEAR: Readonly<Record<Gear, GearKind>> = {
  mask: {
    center: [0, 1.6575, 0.158],
    down: [0, 0, -1],
    lies: 0.065,
    flies: 0.6,
    slid: 0.18,
    hop: 0.07,
  },
  helmet: {
    center: [0, 1.7378, 0.0816],
    down: [-0.303, -0.906, 0.297],
    lies: 0.0715,
    flies: 0.6,
    slid: 0.18,
    hop: 0.07,
  },
  cap: {
    center: [0, 1.7871, 0.0865],
    down: [0, -0.993, 0.116],
    lies: 0.0608,
    flies: 0.72,
    slid: 0.1,
    hop: 0.015,
  },
};
type Spot = readonly [x: number, z: number];
type Worn = "cap" | "helmet" | "mask" | "shell" | "none";
/** Seconds of sliding on. */
const SLIDES = 0.45;
const GRAVITY = 9.81;
/** Seconds in which a mask from the ground comes into the hand, and one in the hand onto the face. */
const TAKES = 0.15;
const SETS = 0.2;
/** How far a crown has given way with nothing in it: in a hand or in the air, and on the ground. */
const LIMP = 0.3;
const SLUMPED = 0.6;
/** It trembles after it lands: times a second, and seconds until that has mostly gone. */
const TREMBLES = 5;
const CALMS = 0.16;

const onHim = ({ root, scale: size, pose }: ActorFrame, gear: Gear): Loose => ({
  at: toWorld(root, size, onHead(pose, GEAR[gear].center)),
  turn: multiply(axisAngle([0, 1, 0], root.yaw), headTurn(pose)),
  scale: size,
  give: 0,
});

/** Where somebody's head is. */
export const headPoint = (track: ActorTrack, t: number): Vec3 =>
  onHim(sampleActor(track, t), "cap").at;

/** In the throwing hand, held just as it was when that hand took it off the head at `taken`. */
const inHand = (track: ActorTrack, t: number, taken: number, gear: Gear): Loose => {
  const worn = onHim(sampleActor(track, taken), gear);
  const [from, turned] = [handPoint(track, taken, "throwing"), handTurn(track, taken, "throwing")];
  const turn = multiply(handTurn(track, t, "throwing"), conjugate(turned));
  const at = add(handPoint(track, t, "throwing"), rotate(turn, sub(worn.at, from)));
  return {
    at,
    turn: multiply(turn, worn.turn),
    scale: worn.scale,
    give: LIMP * smooth((t - taken) / 0.3),
  };
};

const lying = ({ equipment, physique }: ActorTrack, [x, z]: Spot, gear: Gear): Loose => {
  const [aside, ...rest] = GEAR[gear].down;
  const down: Vec3 = [equipment.earFlap === "r" ? -aside : aside, ...rest];
  const axis = cross(down, [0, -1, 0]);
  const settled = axisAngle(normalize(axis), Math.atan2(length(axis), -down[1]));
  return {
    at: [x, groundHeight(x, z) + GEAR[gear].lies * physique.height, z],
    // Every one of them lies differently, but always the same way.
    turn: multiply(axisAngle([0, 1, 0], (x * 7 + z * 13) % (2 * Math.PI)), settled),
    scale: physique.height,
    give: SLUMPED,
  };
};

const flying = (
  from: Loose,
  to: Loose,
  age: number,
  { flies, slid: share, lies, hop: high }: GearKind,
): Loose => {
  if (age >= flies + SLIDES) return to;
  const lands = mix(from.at, to.at, 1 - share);
  const bounce: Vec3 = [lands[0], groundHeight(lands[0], lands[2]) + lies * from.scale, lands[2]];
  const turn = slerp(from.turn, to.turn, smooth(age / (flies + SLIDES * 0.6)));
  if (age < flies) {
    const velocity = scale(
      sub(bounce, addScaled(from.at, [0, -GRAVITY / 2, 0], flies ** 2)),
      1 / flies,
    );
    const at = addScaled(addScaled(from.at, velocity, age), [0, -GRAVITY / 2, 0], age ** 2);
    return {
      at,
      turn,
      scale: from.scale,
      give: from.give + (LIMP - from.give) * smooth(age / 0.2),
    };
  }
  const slid = (age - flies) / SLIDES;
  const along = mix(bounce, to.at, 1 - (1 - slid) ** 2);
  const hop = Math.max(0, 1 - slid / 0.6) * Math.min(1, slid / 0.6) * 4 * high;
  const since = age - flies;
  const trembles = Math.exp(-since / CALMS) * Math.cos(since * TREMBLES * 2 * Math.PI);
  // Onto the ground it gives way at once, not from one picture to the next.
  const give = LIMP + (SLUMPED + (1 - SLUMPED) * trembles - LIMP) * smooth(since / 0.04);
  return { at: add(along, [0, hop, 0]), turn, scale: from.scale, give };
};

const between = (a: Loose, b: Loose, share: number): Loose => ({
  at: mix(a.at, b.at, share),
  turn: slerp(a.turn, b.turn, share),
  scale: b.scale,
  give: a.give + (b.give - a.give) * share,
});

/** Whether it is where it belongs at that moment. */
const isWorn = ({ headgear }: ActorTrack, t: number): boolean => {
  if (!headgear) return true;
  const { lies, thrown, taken = thrown?.t ?? Infinity, on = Infinity } = headgear;
  return t >= on || (!lies && t < taken);
};
export const isMasked = (track: ActorTrack, t: number): boolean =>
  track.equipment.head === "mask" && isWorn(track, t);

/** What somebody has on their head at that moment. */
export const headAt = (track: ActorTrack, t: number): Worn => {
  const { head } = track.equipment;
  if (isWorn(track, t)) return head;
  return head === "mask" ? "shell" : "none";
};

/** The mask, helmet or cap that somebody has lost or taken off, or null while it is on. */
export const looseGear = (track: ActorTrack, t: number): Loose | null => {
  const { headgear } = track;
  const gear = track.equipment.head;
  if (!headgear || isWorn(track, t)) return null;
  const { lies, taken = Infinity, thrown, on = Infinity } = headgear;
  if (lies && t < taken) return lying(track, lies, gear);
  if (thrown && t >= thrown.t) {
    // One that no hand has taken falls off by itself.
    const from =
      headgear.taken === undefined
        ? onHim(sampleActor(track, thrown.t), gear)
        : inHand(track, thrown.t, taken, gear);
    return flying(from, lying(track, thrown.to, gear), t - thrown.t, GEAR[gear]);
  }
  if (!lies) return inHand(track, t, taken, gear);
  // From the ground it comes to be held as it will be set on the face.
  const held = inHand(track, t, on, gear);
  if (t < taken + TAKES)
    return between(lying(track, lies, gear), held, smooth((t - taken) / TAKES));
  if (t <= on - SETS) return held;
  return between(held, onHim(sampleActor(track, t), gear), smooth((t - on + SETS) / SETS));
};
