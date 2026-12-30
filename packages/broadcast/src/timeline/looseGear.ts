import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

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

/**
 * Where something lands that falls off a moving head at `t`: `carried` seconds of his own way
 * further on, and `aside` metres to the side where nobody comes by. `from` says where he is if his
 * body is far ahead of his feet.
 */
export const landsAt = (
  draft: ScriptDraft,
  track: ActorTrack,
  { t, carried, aside, from }: { t: number; carried: number; aside: number; from?: GroundPoint },
): GroundPoint => {
  const [{ at, yaw }, { at: soon }] = [sampleRoot(track, t), sampleRoot(track, t + 0.1)];
  const way = [0, 1].map((i) => ((soon[i] - at[i]) / 0.1) * carried);
  const speed = Math.hypot(...way);
  const [x, z] = speed > 0.1 ? [way[0] / speed, way[1] / speed] : [Math.sin(yaw), Math.cos(yaw)];
  const [startX, startZ] = from ?? at;
  const spots = [aside, -aside].map(
    (side): GroundPoint => [startX + way[0] - z * side, startZ + way[1] + x * side],
  );
  const room = (spot: GroundPoint): number =>
    Math.min(...[...draft.actors.values()].map((one) => clearOf(one.track, spot, t + 0.5)));
  return room(spots[0]) >= room(spots[1]) ? spots[0] : spots[1];
};

/** How far the arm's movement reaches on either side. */
const ARM = 0.75;
/** Seconds after the last thing he did, or after the cut, before he goes for it. */
const SETS_OFF = 0.4;
/** Metres a second there and back. */
const STROLLS = 1.9;
/** … and farther than this, metres, he jogs. */
const FAR = 9;
const JOGS = 3.4;
/** How far beside his foot he picks it up, metres. */
const BESIDE = 0.42;
/** Seconds before he is back that it is on. */
const ON_THE_WAY = 0.35;

/** Where a mask, helmet or cap lies at the end of a play, if its owner has not got it. */
export const gearLeft = (track: ActorTrack, t: number): GroundPoint | undefined => {
  const { headgear } = track;
  if (!headgear || t >= (headgear.on ?? Infinity)) return undefined;
  if (headgear.thrown) return t >= headgear.thrown.t ? headgear.thrown.to : undefined;
  return headgear.lies && t < (headgear.taken ?? Infinity) ? headgear.lies : undefined;
};

/**
 * After the last play somebody goes by his mask, helmet or cap, picks it up and puts it on as he gets
 * to his post. Says when he is there.
 */
export const fetchGear = (
  owner: ActorDraft,
  lies: GroundPoint,
  { post, from }: { post: { at: GroundPoint; yaw: number }; from: number },
): number => {
  const { track } = owner;
  const start = from + SETS_OFF;
  const here = owner.where(start).at;
  // He comes to it so that it lies ahead of his free hand.
  const heading = yawToward(here, lies);
  const out = (track.throws === "R" ? -1 : 1) * BESIDE * 0.6;
  const spot: GroundPoint = [
    lies[0] - Math.sin(heading) * BESIDE - Math.cos(heading) * out,
    lies[1] - Math.cos(heading) * BESIDE + Math.sin(heading) * out,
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
  const on = back - ON_THE_WAY;
  track.headgear = { lies, taken, on };
  owner.reach("throwing", on, null, ARM, `${track.equipment.head}_on`);
  return on + ARM;
};
