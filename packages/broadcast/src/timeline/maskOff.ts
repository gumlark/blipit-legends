import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { canFall, isMask } from "@blipit/scene3d/timeline/headgear";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { LIFTS } from "@blipit/scene3d/timeline/worn";

import { clearOf } from "./looseGear";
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
const FLINGS = LIFTS + 0.32;
/** Seconds at least from letting go of it to the catch. */
const HANDS_FREE = 0.62;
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
  if (!canFall() || !catcher || !isMask(catcher.track.equipment.head)) return;
  const { track } = catcher;
  // One he has only just fetched stays on, and one that still lies there can't be thrown.
  if (track.headgear) return;
  const chase = chaseOf(draft, track);
  if (!chase) return;
  const { taken, gets } = chase;
  const thrown = taken + FLINGS;
  // No time for it: he gets this one with the mask on.
  if (thrown > gets - HANDS_FREE) return;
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
  track.headgear = { taken, thrown: { t: thrown, toward: to } };
  catcher.reach("throwing", taken, null, ARM, "mask_off");
};
