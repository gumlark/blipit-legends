import type { Vec3 } from "../field/geometry";
import { headTurn, onHead } from "../motion/onHead";
import type { BodyPose, Quat } from "../motion/types";
import {
  add,
  alignFrame,
  axisAngle,
  conjugate,
  mix,
  multiply,
  normalize,
  rotate,
  scale,
  slerp,
  smooth,
  sub,
} from "../motion/vec";
import { type ActorFrame, handPoint, handTurn, sampleActor, sampleRoot, toWorld } from "./sampling";
import type { ActorTrack, Lying } from "./types";

/** Masks, helmets and caps on heads and in hands. */
export type Gear = "mask" | "hockey" | "helmet" | "cap";
/** The two that a catcher wears over his face, each held by its chin. */
export const isMask = (worn: string): boolean => worn === "mask" || worn === "hockey";

/** The middle of each on the reference body, about which it turns. */
export const CENTER: Readonly<Record<Gear, Vec3>> = {
  mask: [0, 1.6575, 0.158],
  hockey: [0, 1.7, 0.055],
  helmet: [0, 1.7378, 0.0816],
  cap: [0, 1.7871, 0.0865],
};
/** Where fingers hold it, on the head: the bill, or the chin of a mask. To the left of its middle. */
export const HOLD: Readonly<Record<Gear, Vec3>> = {
  mask: [0.03, 1.585, 0.185],
  hockey: [0.03, 1.55, 0.2],
  helmet: [0.03, 1.755, 0.225],
  cap: [0.03, 1.765, 0.215],
};
/** Somebody holds it on the side of the hand that he throws with. */
export const holdOf = (gear: Gear, throws: "L" | "R"): Vec3 => {
  const [x, y, z] = HOLD[gear];
  return [throws === "R" ? -x : x, y, z];
};

export interface Placed {
  at: Vec3;
  turn: Quat;
}

/**
 * How it comes over the head: tilted back, from above and in front, and at last a pull at the bill.
 * A mask comes from the front, chin last. Each is an offset from how it sits, in the head's frame.
 */
export const SETTLES = 0.6;
/** Seconds before it is on that it touches the head, and is pulled down from there. */
const PULL = 0.2;
const COMES: Readonly<Record<Gear, { from: Vec3; tip: number; loose: Vec3; tilt: number }>> = {
  mask: { from: [0, 0.05, 0.16], tip: 0.35, loose: [0, 0.012, 0.022], tilt: 0.1 },
  // All round the head: it comes from above like a helmet, with the chin far enough ahead of the face.
  hockey: { from: [0, 0.19, 0.1], tip: 0.7, loose: [0, 0.03, 0.012], tilt: 0.16 },
  helmet: { from: [0, 0.17, 0.05], tip: 0.55, loose: [0, 0.035, 0], tilt: 0.16 },
  cap: { from: [0, 0.13, 0.05], tip: 0.6, loose: [0, 0.02, -0.004], tilt: 0.2 },
};
/** Where it is, against how it sits on the head, `before` seconds before it is on. */
export const comingOn = (gear: Gear, before: number): Placed => {
  const { from, tip, loose, tilt } = COMES[gear];
  if (before <= 0) return { at: [0, 0, 0], turn: [0, 0, 0, 1] };
  if (before < PULL) {
    const left = smooth(before / PULL);
    return { at: scale(loose, left), turn: axisAngle([1, 0, 0], -tilt * left) };
  }
  const far = smooth((before - PULL) / (SETTLES - PULL));
  return { at: mix(loose, from, far), turn: axisAngle([1, 0, 0], -(tilt + (tip - tilt) * far)) };
};

/** A point of it on the reference head, once it has moved from there. */
export const movedBy = (gear: Gear, { at, turn }: Placed, point: Vec3): Vec3 =>
  add(add(CENTER[gear], at), rotate(turn, sub(point, CENTER[gear])));

const ON: Placed = { at: [0, 0, 0], turn: [0, 0, 0, 1] };
const inWorld = ({ root, scale: size, pose }: ActorFrame, gear: Gear, off: Placed): Placed => ({
  at: toWorld(root, size, onHead(pose, add(CENTER[gear], off.at))),
  turn: multiply(multiply(axisAngle([0, 1, 0], root.yaw), headTurn(pose)), off.turn),
});
/** On the head of its owner, or that much off it. */
export const onHim = (track: ActorTrack, t: number, gear: Gear, off = ON): Placed =>
  inWorld(sampleActor(track, t), gear, off);

/** Where the hand's hold on it is, in a pose that stands on its own. */
export const holdPoint = (
  pose: BodyPose,
  { gear, throws, before }: { gear: Gear; throws: "L" | "R"; before: number },
): Vec3 => onHead(pose, movedBy(gear, comingOn(gear, before), holdOf(gear, throws)));

/** How it lies in the throwing hand, seen from that hand. */
const seenFromHand = (track: ActorTrack, t: number, { at, turn }: Placed): Placed => {
  const back = conjugate(handTurn(track, t, "throwing"));
  return {
    at: rotate(back, sub(at, handPoint(track, t, "throwing"))),
    turn: multiply(back, turn),
  };
};
/** The point where it is held, seen from its middle. */
const gripOf = (track: ActorTrack, gear: Gear): Vec3 =>
  scale(sub(holdOf(gear, track.throws), CENTER[gear]), track.physique.height);

/** Seconds after it is picked up in which it comes to hang from the fingers. */
const HANGS = { from: 0.3, to: 0.9 };
/** Seconds in which the hand comes up with it to above the head. */
const RAISES = 0.75;
/** How far it hangs away from the leg, as a slope. */
const CLEAR = 0.4;

/** On its way with him: it hangs by its bill or its chin, with its outside away from his leg. */
const hanging = ({ throws }: ActorTrack, yaw: number, gear: Gear): Quat => {
  const side = throws === "R" ? -1 : 1;
  const away: Vec3 = [side * Math.cos(yaw), 0, -side * Math.sin(yaw)];
  const bill = normalize(sub([0, 1, 0], scale(away, CLEAR)));
  const top = normalize(add(away, [0, CLEAR, 0]));
  return isMask(gear)
    ? alignFrame([0, -1, 0], [0, 0, 1], bill, top)
    : alignFrame([0, 0, 1], [0, 1, 0], bill, top);
};

/** In the throwing hand, held as it was when that hand took it, or as it will be put on. */
export const inHand = (track: ActorTrack, t: number, gear: Gear): Placed => {
  const { lies, thrown, on, ...headgear } = track.headgear!;
  // Taken off to be put on again, it is in the hand alone once it is clear of the head.
  const wipes = !lies && !thrown;
  const taken = (headgear.taken ?? 0) + (wipes ? SETTLES : 0);
  const [point, turned] = [handPoint(track, t, "throwing"), handTurn(track, t, "throwing")];
  const taking = seenFromHand(
    track,
    taken,
    lies ?? onHim(track, taken, gear, wipes ? comingOn(gear, SETTLES) : ON),
  );
  if (on === undefined)
    return { at: add(point, rotate(turned, taking.at)), turn: multiply(turned, taking.turn) };
  const sets = on - SETTLES;
  const putting = seenFromHand(track, sets, onHim(track, sets, gear, comingOn(gear, SETTLES)));
  const raise = Math.min(RAISES, (sets - taken) / 2);
  const lifts = sets - raise;
  const down = Math.min(1, (lifts - taken) / HANGS.to);
  const hung = taken + HANGS.to * down;
  const hangs = wipes
    ? 0
    : smooth((t - taken - HANGS.from * down) / (hung - taken - HANGS.from * down));
  const rises = smooth((t - lifts) / raise);
  const back = conjugate(handTurn(track, Math.min(Math.max(t, hung), lifts), "throwing"));
  const yaw = sampleRoot(track, Math.min(Math.max(t, hung), lifts)).yaw;
  // Everything is seen from the hand: it turns about the fingers, not about its own middle.
  const carried = multiply(back, hanging(track, yaw, gear));
  const turn = slerp(slerp(taking.turn, carried, hangs), putting.turn, rises);
  const grip = gripOf(track, gear);
  const [first, last] = [taking, putting].map((one) => add(one.at, rotate(one.turn, grip)));
  const fingers = mix(scale(first, 1 - hangs), last, rises);
  return {
    at: add(point, rotate(turned, sub(fingers, rotate(turn, grip)))),
    turn: multiply(turned, turn),
  };
};

/** Where the fingers take hold of something that lies there. */
export const gripOn = (
  { throws, physique, equipment }: Pick<ActorTrack, "throws" | "physique" | "equipment">,
  { at, turn }: Lying,
): Vec3 => {
  const { head } = equipment;
  return add(at, rotate(turn, scale(sub(holdOf(head, throws), CENTER[head]), physique.height)));
};
