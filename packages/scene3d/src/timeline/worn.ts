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
import {
  type ActorFrame,
  type HandKind,
  handPoint,
  handTurn,
  sampleActor,
  sampleRoot,
  toWorld,
} from "./sampling";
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

/** Seconds in which it comes over the head and is pulled down. */
export const SETTLES = 0.6;
/** Seconds before it is on that it touches the head, and is pulled down from there. */
const PULL = 0.2;
/** Seconds in which a hand has a mask off the head, before it flings it aside. */
export const LIFTS = 0.32;

/** An offset from how it sits, in the head's frame, and how far its front is tipped up. */
interface Stop {
  at: Vec3;
  tip: number;
}
/**
 * The way it goes over the head, from where it sits. A helmet or a cap is tilted back. The harness
 * of a mask goes around the helmet, and one in one piece just fits over nose and chin, so both go
 * nearly straight up, with the chin leading: characters.integration.test.ts looks for anything in the way.
 * `loose` is how high it first touches the head.
 */
const WAYS: Readonly<Record<Gear, { loose: number; stops: readonly Stop[] }>> = {
  mask: {
    loose: 0.018,
    stops: [
      { at: [0, 0.03, 0.01], tip: 0.1 },
      { at: [0, 0.07, 0.003], tip: 0.16 },
      { at: [0, 0.2, 0], tip: 0.2 },
    ],
  },
  hockey: {
    loose: 0.03,
    stops: [
      { at: [0, 0.05, 0], tip: 0.25 },
      { at: [0, 0.07, 0], tip: 0.3 },
      { at: [0, 0.25, 0.01], tip: 0.3 },
    ],
  },
  helmet: {
    loose: 0.035,
    stops: [
      { at: [0, 0.035, 0], tip: 0.16 },
      { at: [0, 0.17, 0.05], tip: 0.55 },
    ],
  },
  cap: {
    loose: 0.02,
    stops: [
      { at: [0, 0.02, -0.004], tip: 0.2 },
      { at: [0, 0.13, 0.05], tip: 0.6 },
    ],
  },
};
const SITS: Stop = { at: [0, 0, 0], tip: 0 };
/** That high up on its way. */
const upBy = (gear: Gear, up: number): Placed => {
  const { stops } = WAYS[gear];
  const next = stops.slice(0, -1).filter(({ at }) => at[1] < up).length;
  const [below, above] = [stops[next - 1] ?? SITS, stops[next]];
  const share = (up - below.at[1]) / (above.at[1] - below.at[1]);
  const tip = below.tip + (above.tip - below.tip) * share;
  return { at: mix(below.at, above.at, share), turn: axisAngle([1, 0, 0], -tip) };
};
const topOf = (gear: Gear): number => WAYS[gear].stops.at(-1)!.at[1];

/** Where it is, against how it sits on the head, `before` seconds before it is on. */
export const comingOn = (gear: Gear, before: number): Placed => {
  const { loose } = WAYS[gear];
  if (before < PULL) return upBy(gear, loose * smooth(Math.max(0, before) / PULL));
  const far = smooth(Math.min(1, (before - PULL) / (SETTLES - PULL)));
  return upBy(gear, loose + (topOf(gear) - loose) * far);
};
/** The same for a mask, `since` seconds after a hand took it to throw it off: all in one go. */
export const goingOff = (gear: Gear, since: number): Placed =>
  upBy(gear, topOf(gear) * Math.min(1, Math.max(0, since) / LIFTS) ** 1.5);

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
  { gear, throws, off }: { gear: Gear; throws: "L" | "R"; off: Placed },
): Vec3 => onHead(pose, movedBy(gear, off, holdOf(gear, throws)));

/** The hand that has it, and the side of the body that hand is on, as if he threw with it. */
export const heldBy = ({
  throws,
  headgear,
}: Pick<ActorTrack, "throws" | "headgear">): { hand: HandKind; throws: "L" | "R" } => {
  if (headgear?.hand !== "glove") return { hand: "throwing", throws };
  return { hand: "glove", throws: throws === "R" ? "L" : "R" };
};

/** How it lies in the hand, seen from that hand. */
const seenFromHand = (track: ActorTrack, t: number, { at, turn }: Placed): Placed => {
  const { hand } = heldBy(track);
  const back = conjugate(handTurn(track, t, hand));
  return {
    at: rotate(back, sub(at, handPoint(track, t, hand))),
    turn: multiply(back, turn),
  };
};
/** The point where it is held, seen from its middle. */
const gripOf = (track: ActorTrack, gear: Gear): Vec3 =>
  scale(sub(holdOf(gear, heldBy(track).throws), CENTER[gear]), track.physique.height);

/** Seconds after it is picked up in which it comes to hang from the fingers. */
const HANGS = { from: 0.3, to: 0.9 };
/** Seconds in which the hand comes up with it to above the head. */
const RAISES = 0.75;
/** How far it hangs away from the leg, as a slope. */
const CLEAR = 0.4;

/** On its way with him: it hangs by its bill or its chin, with its outside away from his leg. */
const hanging = (track: ActorTrack, yaw: number, gear: Gear): Quat => {
  const side = heldBy(track).throws === "R" ? -1 : 1;
  const away: Vec3 = [side * Math.cos(yaw), 0, -side * Math.sin(yaw)];
  const bill = normalize(sub([0, 1, 0], scale(away, CLEAR)));
  const top = normalize(add(away, [0, CLEAR, 0]));
  return isMask(gear)
    ? alignFrame([0, -1, 0], [0, 0, 1], bill, top)
    : alignFrame([0, 0, 1], [0, 1, 0], bill, top);
};

/** In the hand, held as it was when that hand took it, or as it will be put on. */
export const inHand = (track: ActorTrack, t: number, gear: Gear): Placed => {
  const { lies, thrown, on, ...headgear } = track.headgear!;
  // Taken off a head, it is in the hand alone once it is clear of that.
  const { hand } = heldBy(track);
  const carries = hand === "glove";
  const wipes = !lies && !thrown && !carries;
  const taken = (headgear.taken ?? 0) + (lies ? 0 : wipes ? SETTLES : LIFTS);
  const clear = wipes ? comingOn(gear, SETTLES) : goingOff(gear, LIFTS);
  const [point, turned] = [handPoint(track, t, hand), handTurn(track, t, hand)];
  const taking = seenFromHand(track, taken, lies ?? onHim(track, taken, gear, clear));
  if (on === undefined && !carries)
    return { at: add(point, rotate(turned, taking.at)), turn: multiply(turned, taking.turn) };
  const sets = (on ?? Infinity) - SETTLES;
  const putting =
    on === undefined
      ? taking
      : seenFromHand(track, sets, onHim(track, sets, gear, comingOn(gear, SETTLES)));
  const raise = Math.min(RAISES, (sets - taken) / 2);
  const lifts = sets - raise;
  const down = Math.min(1, (lifts - taken) / HANGS.to);
  const hung = taken + HANGS.to * down;
  const hangs = wipes
    ? 0
    : smooth((t - taken - HANGS.from * down) / (hung - taken - HANGS.from * down));
  const rises = on === undefined ? 0 : smooth((t - lifts) / raise);
  const back = conjugate(handTurn(track, Math.min(Math.max(t, hung), lifts), hand));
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
