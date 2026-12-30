import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

import type { ScriptDraft } from "./scriptDraft";

/** Catches of a ball that came down from high up. */
const POPS = new Set<MotionName>(["field_catch_high", "field_catch_run"]);
/** Seconds after he sets off in which he finds the ball first. */
const LOOKS_UP = 0.55;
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
];

/** Share of his own way during the flight that the mask goes along with him. */
const CARRIED = 0.3;

const clearOf = (track: ActorTrack, spot: GroundPoint, from: number): number => {
  let nearest = Infinity;
  for (let t = from; t < from + 4; t += 0.2) {
    if (t > track.visible[1]) break;
    const { at } = sampleRoot(track, t);
    nearest = Math.min(nearest, Math.hypot(at[0] - spot[0], at[1] - spot[1]));
  }
  return nearest;
};

/**
 * A catcher under a pop fly finds the ball, then throws off his mask to see it, to the side of his
 * free hand and out of everybody's way.
 */
export const throwOffMask = (draft: ScriptDraft): void => {
  const catcher = draft.actors.get("C");
  if (!catcher || catcher.track.equipment.head !== "mask") return;
  const { track } = catcher;
  const catches = track.segments.find(({ motion }) => POPS.has(motion));
  if (!catches) return;
  const caught = track.reaches.find(
    ({ hand, t, like }) => hand === "glove" && !like && t >= catches.t0 && t <= catches.t1,
  );
  const up = track.segments.findLast(
    ({ motion, t1 }) => motion.startsWith("catcher_") && t1 <= catches.t0 + 0.01,
  );
  if (!caught || !up) return;
  const taken = up.t1 + LOOKS_UP;
  const thrown = taken + FLINGS;
  // No time for it: he catches this one with the mask on.
  if (thrown > caught.t - HANDS_FREE + FLINGS) return;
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
  const to = spots.reduce((best, spot) => (room(spot) > room(best) + 0.05 ? spot : best));
  track.headgear = { taken, thrown: { t: thrown, to } };
  catcher.reach("throwing", taken, null, ARM, "mask_off");
};
