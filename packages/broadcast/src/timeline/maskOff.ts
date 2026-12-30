import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance, yawToward } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";
import type { ScriptDraft } from "./scriptDraft";

/** Catches of a ball that came down from high up. */
const POPS = new Set<MotionName>(["field_catch_high", "field_catch_run"]);
/** Seconds after he sets off in which he finds a ball in the air first. */
const LOOKS_UP = 0.55;
/** … and one behind him, which he goes after at once. */
const TURNS = 0.2;
/** How far behind the plate he picks up a ball that got by him, metres. Nearer, he just reaches. */
const BEHIND = 2.5;
/** Seconds from taking the mask to letting go of it. */
const FLINGS = 0.33;
/** Both hands are free again this long before the catch. */
const HANDS_FREE = 0.95;
/** How far the arm's movement reaches on either side. */
const ARM = 0.75;
/** Where the mask may go, metres to the side of the free hand and ahead of him. */
const ASIDE: readonly GroundPoint[] = [
  [2.2, -0.9],
  [2.4, 0.4],
  [1.7, -1.9],
  [2, 1.8],
  [1.1, -2.4],
  [1.1, 2.4],
  [2.8, -2],
];

/** Share of his own way during the flight that the mask goes along with him. */
const CARRIED = 0.3;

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

/** Seconds from the hand to the ground, and how near it may fly by somebody's middle, metres. */
const FLIES = 0.6;
const PASSES = 0.6;
/** How near this player a mask flies by on its way. */
const missesBy = (
  track: ActorTrack,
  { from, to, t }: { from: GroundPoint; to: GroundPoint; t: number },
): number => {
  let nearest = Infinity;
  for (let share = 0; share <= 1; share += 0.1) {
    const { at } = sampleRoot(track, t + share * FLIES);
    const [x, z] = [0, 1].map((i) => from[i] + (to[i] - from[i]) * share - at[i]);
    nearest = Math.min(nearest, Math.hypot(x, z));
  }
  return nearest;
};

/** When he takes hold of his mask, and when he has the ball, if it is a play to do so. */
const chaseOf = (draft: ScriptDraft, { segments, reaches, path }: ActorTrack) => {
  const catches = segments.find(({ motion }) => POPS.has(motion));
  const up = segments.findLast(
    ({ motion, t1 }) => motion.startsWith("catcher_") && t1 <= (catches?.t0 ?? Infinity) + 0.01,
  );
  if (!up) return null;
  const gets = reaches.find(
    ({ hand, t, like }) => hand === "glove" && !like && t > up.t1 && t <= (catches?.t1 ?? Infinity),
  );
  if (!gets) return null;
  if (catches) return { taken: up.t1 + LOOKS_UP, gets: gets.t };
  // With nobody on it doesn't matter where the ball goes, and he keeps it on.
  const batter = draft.actors.get("batter")?.track.segments ?? [];
  const runs =
    [...draft.actors.keys()].some((role) => role.startsWith("runner_")) ||
    batter.some(({ motion }) => motion === "run");
  const there = path.findLast(({ t }) => t <= gets.t);
  return runs && there && there.at[1] > BEHIND ? { taken: up.t1 + TURNS, gets: gets.t } : null;
};

/**
 * A catcher under a pop fly finds the ball, then throws off his mask to see it, to the side of his
 * free hand and out of everybody's way. After a pitch that got by him he does so as he turns.
 */
export const throwOffMask = (draft: ScriptDraft): void => {
  const catcher = draft.actors.get("C");
  if (!catcher || catcher.track.equipment.head !== "mask") return;
  const { track } = catcher;
  // One he has only just fetched stays on, and one that still lies there can't be thrown.
  if (track.headgear) return;
  const chase = chaseOf(draft, track);
  if (!chase) return;
  const { taken, gets } = chase;
  const thrown = taken + FLINGS;
  // No time for it: he gets this one with the mask on.
  if (thrown > gets - HANDS_FREE + FLINGS) return;
  const { at, yaw } = sampleRoot(track, thrown);
  const soon = sampleRoot(track, thrown + 0.1).at;
  const going = [0, 1].map((i) => ((soon[i] - at[i]) / 0.1) * CARRIED);
  const out = track.throws === "R" ? -1 : 1;
  const spots = ASIDE.map(([side, ahead]): GroundPoint => {
    const [x, z] = [out * side, ahead];
    return [
      at[0] + going[0] + x * Math.cos(yaw) + z * Math.sin(yaw),
      at[1] + going[1] - x * Math.sin(yaw) + z * Math.cos(yaw),
    ];
  });
  const room = (spot: GroundPoint): number =>
    Math.min(1.2, ...[...draft.actors.values()].map((a) => clearOf(a.track, spot, thrown + 0.4)));
  const others = [...draft.actors.values()].filter((actor) => actor !== catcher);
  const isClear = (to: GroundPoint): boolean =>
    others.every(
      ({ track: other }) => missesBy(other, { from: [at[0], at[1]], to, t: thrown }) > PASSES,
    );
  const free = spots.filter(isClear);
  // Somebody is in the way wherever he throws it.
  if (free.length === 0) return;
  const to = free.reduce((best, spot) => (room(spot) > room(best) + 0.05 ? spot : best));
  track.headgear = { taken, thrown: { t: thrown, to } };
  catcher.reach("throwing", taken, null, ARM, "mask_off");
};

/** Seconds after the last thing he did, or after the cut, before he goes for it. */
const SETS_OFF = 0.4;
/** Metres a second there and back. */
const STROLLS = 1.9;
/** How far beside his foot he picks it up, metres. */
const BESIDE = 0.42;
/** Seconds before he is back that it is on. */
const ON_THE_WAY = 0.35;

/** Where a mask or helmet lies at the end of a play, if its owner has not got it. */
export const gearLeft = (track: ActorTrack, t: number): GroundPoint | undefined => {
  const { headgear } = track;
  if (!headgear || t >= (headgear.on ?? Infinity)) return undefined;
  if (headgear.thrown) return t >= headgear.thrown.t ? headgear.thrown.to : undefined;
  return headgear.lies && t < (headgear.taken ?? Infinity) ? headgear.lies : undefined;
};

/**
 * After the last play somebody goes by his mask or helmet, picks it up and puts it on as he gets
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
  const walk = (a: GroundPoint, b: GroundPoint) => distance(a, b) / STROLLS + 0.6;
  const there = start + walk(here, spot);
  owner.go({ t0: start, t1: there, via: [spot], yaw: heading });
  const taken = there + owner.markerOf("mask_lift", "touch");
  const up = owner.play("mask_lift", there);
  const back = up + walk(spot, post.at) + 0.3;
  owner.go({ t0: up, t1: back, via: [post.at], yaw: post.yaw });
  const on = back - ON_THE_WAY;
  track.headgear = { lies, taken, on };
  owner.reach("throwing", on, null, ARM, track.equipment.head === "mask" ? "mask_on" : "helmet_on");
  return on + ARM;
};
