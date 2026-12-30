import type { Vec3 } from "../field/geometry";
import { groundHeight } from "../field/ground";
import { headTurn, onHead } from "../motion/onHead";
import type { Quat } from "../motion/types";
import {
  add,
  addScaled,
  axisAngle,
  conjugate,
  mix,
  multiply,
  rotate,
  scale,
  slerp,
  smooth,
  sub,
} from "../motion/vec";
import { type ActorFrame, handPoint, handTurn, sampleActor, toWorld } from "./sampling";
import type { ActorTrack } from "./types";

/** Where a mask is that nobody wears, and which way it is turned. */
export interface Loose {
  at: Vec3;
  turn: Quat;
  /** Size of whoever it belongs to. */
  scale: number;
}

/** The middle of the mask on the reference body, about which it turns. */
export const MASK_CENTER: Vec3 = [0, 1.6575, 0.158];
/** Metres from there down to the ground when it lies on its padding, the cage up. */
export const MASK_LIES = 0.065;
const ONTO_ITS_BACK = axisAngle([1, 0, 0], -Math.PI / 2);
/** Seconds in the air, then sliding on. */
const FLIES = 0.6;
const SLIDES = 0.45;
/** Share of the way that it slides, and how high it hops, metres. */
const SLID = 0.18;
const HOP = 0.07;
const GRAVITY = 9.81;
/** Seconds in which a mask from the ground comes into the hand, and one in the hand onto the face. */
const TAKES = 0.15;
const SETS = 0.2;

const onFace = ({ root, scale: size, pose }: ActorFrame): Loose => ({
  at: toWorld(root, size, onHead(pose, MASK_CENTER)),
  turn: multiply(axisAngle([0, 1, 0], root.yaw), headTurn(pose)),
  scale: size,
});

/** In the throwing hand, held just as it was when that hand took it off the face at `taken`. */
const inHand = (track: ActorTrack, t: number, taken: number): Loose => {
  const face = onFace(sampleActor(track, taken));
  const [from, turned] = [handPoint(track, taken, "throwing"), handTurn(track, taken, "throwing")];
  const turn = multiply(handTurn(track, t, "throwing"), conjugate(turned));
  const at = add(handPoint(track, t, "throwing"), rotate(turn, sub(face.at, from)));
  return { at, turn: multiply(turn, face.turn), scale: face.scale };
};

const lying = ([x, z]: readonly [number, number], size: number): Loose => ({
  at: [x, groundHeight(x, z) + MASK_LIES * size, z],
  // Every one of them lies differently, but always the same way.
  turn: multiply(axisAngle([0, 1, 0], (x * 7 + z * 13) % (2 * Math.PI)), ONTO_ITS_BACK),
  scale: size,
});

const flying = (from: Loose, to: Loose, age: number): Loose => {
  if (age >= FLIES + SLIDES) return to;
  const lands = mix(from.at, to.at, 1 - SLID);
  const bounce: Vec3 = [
    lands[0],
    groundHeight(lands[0], lands[2]) + MASK_LIES * from.scale,
    lands[2],
  ];
  const turn = slerp(from.turn, to.turn, smooth(age / (FLIES + SLIDES * 0.6)));
  if (age < FLIES) {
    const velocity = scale(
      sub(bounce, addScaled(from.at, [0, -GRAVITY / 2, 0], FLIES ** 2)),
      1 / FLIES,
    );
    const at = addScaled(addScaled(from.at, velocity, age), [0, -GRAVITY / 2, 0], age ** 2);
    return { at, turn, scale: from.scale };
  }
  const slid = (age - FLIES) / SLIDES;
  const along = mix(bounce, to.at, 1 - (1 - slid) ** 2);
  const hop = Math.max(0, 1 - slid / 0.6) * Math.min(1, slid / 0.6) * 4 * HOP;
  return { at: add(along, [0, hop, 0]), turn, scale: from.scale };
};

const between = (a: Loose, b: Loose, share: number): Loose => ({
  at: mix(a.at, b.at, share),
  turn: slerp(a.turn, b.turn, share),
  scale: b.scale,
});

/** Whether the mask is on the face at that moment. */
export const isMasked = ({ equipment, headgear }: ActorTrack, t: number): boolean => {
  if (equipment.head !== "mask") return false;
  if (!headgear) return true;
  const { lies, taken = Infinity, on = Infinity } = headgear;
  return t >= on || (!lies && t < taken);
};

/** What somebody has on their head at that moment. */
export const headAt = (track: ActorTrack, t: number): "cap" | "helmet" | "mask" | "shell" =>
  track.equipment.head === "mask" && !isMasked(track, t) ? "shell" : track.equipment.head;

/** The mask that somebody has taken off, or null while it is on. */
export const looseMask = (track: ActorTrack, t: number): Loose | null => {
  const { headgear } = track;
  if (!headgear || track.equipment.head !== "mask" || isMasked(track, t)) return null;
  const { lies, taken = Infinity, thrown, on = Infinity } = headgear;
  const size = track.physique.height;
  if (lies && t < taken) return lying(lies, size);
  if (thrown && t >= thrown.t)
    return flying(inHand(track, thrown.t, taken), lying(thrown.to, size), t - thrown.t);
  if (!lies) return inHand(track, t, taken);
  // From the ground it comes to be held as it will be set on the face.
  const held = inHand(track, t, on);
  if (t < taken + TAKES) return between(lying(lies, size), held, smooth((t - taken) / TAKES));
  if (t <= on - SETS) return held;
  return between(held, onFace(sampleActor(track, t)), smooth((t - on + SETS) / SETS));
};
