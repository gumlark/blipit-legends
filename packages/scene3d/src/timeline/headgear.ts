import type { Vec3 } from "../field/geometry";
import { mix, slerp, smooth } from "../motion/vec";
import { comingLoose, fallenAt, LOOSENS } from "./fall";
import type { ActorTrack, Lying } from "./types";
import {
  comingOn,
  type Gear,
  goingOff,
  inHand,
  isMask,
  LIFTS,
  onHim,
  type Placed,
  SETTLES,
} from "./worn";

export { canFall, fallenAt, workOnFall } from "./fall";
export { handInRapier } from "./startedRapier";
export { CENTER, type Gear, gripOn, isMask } from "./worn";

/** Where a mask or hat is that nobody wears, and which way it is turned. */
export interface Loose extends Lying {
  /** Size of whoever it belongs to. */
  scale: number;
}

type Worn = Gear | "shell" | "none";

/** Where somebody's head is. */
export const headPoint = (track: ActorTrack, t: number): Vec3 => onHim(track, t, "cap").at;

/** When it stops to sit where it belongs. */
const leavesAt = ({ headgear }: ActorTrack): number => {
  if (!headgear) return Infinity;
  const { lies, taken, thrown } = headgear;
  if (lies) return -Infinity;
  return taken ?? (thrown ? thrown.t - LOOSENS : Infinity);
};
const isWorn = (track: ActorTrack, t: number): boolean =>
  t >= (track.headgear?.on ?? Infinity) || t < leavesAt(track);

export const isMasked = (track: ActorTrack, t: number): boolean =>
  isMask(track.equipment.head) && isWorn(track, t);

/** What somebody has on their head at that moment. */
export const headAt = (track: ActorTrack, t: number): Worn => {
  const { head } = track.equipment;
  if (isWorn(track, t)) return head;
  return head === "mask" ? "shell" : "none";
};

/** During a forehead wipe the cap still covers the hair at both ends of the lift.
 * Allow five centimetres for curls and the lower edge of the tilted crown. */
export const capOverHair = ({ equipment, headgear }: ActorTrack, t: number): boolean => {
  if (equipment.head !== "cap" || !headgear) return false;
  const { taken, on, thrown, lies, hand } = headgear;
  if (thrown || lies || hand || taken === undefined || on === undefined) return false;
  const near = Math.min(t - taken, on - t);
  return t >= taken && t < on && near < SETTLES && comingOn("cap", near).at[1] < 0.05;
};

/** Seconds in which the crown of a cap springs back once it is picked up. */
const SPRINGS = 0.5;
/** Seconds in which the hand's hold gives way to the head's. */
const HANDS_OVER = 0.18;

const between = (a: Placed, b: Placed, share: number): Placed => ({
  at: mix(a.at, b.at, share),
  turn: slerp(a.turn, b.turn, share),
});

/** The mask, helmet or cap that somebody has lost or taken off, or null while it is on. */
export const looseGear = (track: ActorTrack, t: number): Loose | null => {
  const { headgear, equipment, physique } = track;
  if (!headgear || isWorn(track, t)) return null;
  const gear: Gear = equipment.head;
  const scale = physique.height;
  const { lies, taken = Infinity, thrown, on = Infinity } = headgear;
  if (lies && t < taken) return { ...lies, scale };
  if (thrown && t >= thrown.t) return { ...fallenAt(track, t), scale };
  if (thrown && headgear.taken === undefined) return { ...comingLoose(track, t), scale };
  if ((thrown || headgear.hand) && t - taken < LIFTS)
    return { ...onHim(track, t, gear, goingOff(gear, t - taken)), scale };
  // Taken off to wipe a forehead, it leaves the head the way it goes back on.
  const since = lies || thrown || headgear.hand ? Infinity : t - taken;
  if (since < SETTLES) {
    const leaves = onHim(track, t, gear, comingOn(gear, since));
    const share = smooth((since - SETTLES + HANDS_OVER) / HANDS_OVER);
    if (share <= 0) return { ...leaves, scale };
    return { ...between(leaves, inHand(track, t, gear), share), scale };
  }
  const sets = on - SETTLES;
  const limp = lies?.crown && 1 - smooth((t - taken) / SPRINGS);
  const crown = limp ? { crown: lies.crown!.map((give) => give * limp) } : {};
  if (t < sets) return { ...inHand(track, t, gear), ...crown, scale };
  const comes = onHim(track, t, gear, comingOn(gear, on - t));
  const share = smooth((t - sets) / HANDS_OVER);
  if (share >= 1) return { ...comes, scale };
  return { ...between(inHand(track, t, gear), comes, share), scale };
};
