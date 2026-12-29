import type { Bag, EventOf, PlayerId, Track } from "../contract";
import { hypot } from "../math";
import { BAG_AT, LEG } from "../physics";

// Find progress along the actual next basepath after a touch. Running past first in
// foul ground doesn't count. Retreat requires movement away and a return to the same bag.
export const rounded = (track: Track | null, id: PlayerId, target: Bag, tick: number): boolean => {
  if (!track || target < 2) return false;
  const slot = track.who.indexOf(id) * 2;
  if (slot < 0) return false;
  const [x, z] = BAG_AT[(target - 1) as Bag];
  const [tx, tz] = BAG_AT[target];
  return track.rows.some((row, i) => {
    if (track.from + i * track.every < tick) return false;
    const along = ((row[slot]! / 100 - x) * (tx - x) + (row[slot + 1]! / 100 - z) * (tz - z)) / LEG;
    return along > 2;
  });
};

export const gapMetres = (track: Track | null, pickup?: EventOf<"fielded">): number | undefined => {
  if (!track || !pickup || !track.rows.length) return;
  const at = track.who.indexOf(pickup.by) * 2;
  if (at < 0) return;
  const start = track.rows[0]!;
  const near =
    track.rows[Math.round((pickup.tick - track.from) / track.every)] ?? track.rows.at(-1)!;
  return hypot(near[at]! - start[at]!, near[at + 1]! - start[at + 1]!) / 100;
};
