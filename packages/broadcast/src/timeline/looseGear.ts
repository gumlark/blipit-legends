import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { fallenAt, gripOn, headPoint, isMask } from "@blipit/scene3d/timeline/headgear";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack, Lying } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";

/** How near this player comes to a spot in the seconds after `from`, metres. */
export const clearOf = (track: ActorTrack, spot: GroundPoint, from: number): number => {
  let nearest = Infinity;
  for (let t = from; t < from + 4; t += 0.2) {
    if (t > track.visible[1]) break;
    const { at } = sampleRoot(track, t);
    nearest = Math.min(nearest, Math.hypot(at[0] - spot[0], at[1] - spot[1]));
  }
  return nearest;
};

/** Seconds of one stride, about, in which a head goes up and down. */
const STRIDE = 0.36;
/**
 * The moment nearest after `t` at which somebody's head is at its highest: it drops away from under
 * a loose hat then, where a head on its way up would toss it.
 */
export const slipsAt = (track: ActorTrack, t: number): number => {
  let [best, highest] = [t, -Infinity];
  for (let when = t; when < t + STRIDE; when += 0.02) {
    const [, y] = headPoint(track, when);
    if (y > highest) [best, highest] = [when, y];
  }
  return best;
};

/** Seconds before and after it is on in which that arm is busy with it. */
const ARM = 1.5;
/** Seconds after the last thing he did, or after the cut, before he goes for it. */
const SETS_OFF = 0.4;
/** Metres a second there and back. */
const STROLLS = 1.9;
/** … and farther than this, metres, he jogs. */
const FAR = 9;
const JOGS = 3.4;
/** How far beside his foot he picks it up, metres. */
const BESIDE = 0.42;
/** The middle of a hand with its fingers under something on the ground, metres up. */
const LOW = 0.035;
/** Seconds in which that hand goes down to it, and up again. */
const STOOPS = 0.45;
/** Seconds at least from picking it up to having it on. */
const WITH_IT = 2.3;
/** Seconds before he is back that it is on. */
const ON_THE_WAY = 0.35;

/** Where a mask, helmet or cap lies at the end of a play, if its owner has not got it. */
export const gearLeft = (track: ActorTrack, t: number): Lying | undefined => {
  const { headgear } = track;
  if (!headgear || t >= (headgear.on ?? Infinity)) return undefined;
  if (headgear.thrown) return t >= headgear.thrown.t ? fallenAt(track, Infinity) : undefined;
  return headgear.lies && t < (headgear.taken ?? Infinity) ? headgear.lies : undefined;
};

/**
 * After the last play somebody goes by his mask, helmet or cap, picks it up and puts it on as he gets
 * to his post. Says when he is there.
 */
export const fetchGear = (
  owner: ActorDraft,
  lies: Lying,
  { post, from }: { post: { at: GroundPoint; yaw: number }; from: number },
): number => {
  const { track } = owner;
  const start = from + SETS_OFF;
  const here = owner.where(start).at;
  // His fingers go to its bill or its chin, just where that lies.
  const [x, y, z] = gripOn(track, lies);
  const holds: GroundPoint = [x, z];
  const grip: Vec3 = [x, Math.max(y, groundHeight(x, z) + LOW), z];
  // He comes to it so that it lies ahead of his free hand.
  const heading = yawToward(here, holds);
  const out = (track.throws === "R" ? -1 : 1) * BESIDE * 0.6;
  const spot: GroundPoint = [
    holds[0] - Math.sin(heading) * BESIDE - Math.cos(heading) * out,
    holds[1] - Math.cos(heading) * BESIDE + Math.sin(heading) * out,
  ];
  const walk = (a: GroundPoint, b: GroundPoint) => {
    const metres = distance(a, b);
    return metres / (metres > FAR ? JOGS : STROLLS) + 0.6;
  };
  const there = start + walk(here, spot);
  owner.go({ t0: start, t1: there, via: [spot], yaw: heading });
  const taken = there + owner.markerOf("mask_lift", "touch");
  const up = owner.play("mask_lift", there);
  const back = up + walk(spot, post.at) + 0.3;
  owner.go({ t0: up, t1: back, via: [post.at], yaw: post.yaw });
  const on = Math.max(back - ON_THE_WAY, taken + WITH_IT);
  track.headgear = { lies, taken, on };
  owner.reach("throwing", taken, grip, STOOPS);
  owner.reach(
    "throwing",
    on,
    null,
    ARM,
    isMask(track.equipment.head) ? "mask_on" : `${track.equipment.head as "helmet" | "cap"}_on`,
  );
  return on + ARM;
};
