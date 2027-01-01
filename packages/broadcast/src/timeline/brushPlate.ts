import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import { distance } from "@blipit/scene3d/field/geometry";
import { BRUSHES, HOLDS_BRUSH, SWEEPS_AT } from "@blipit/scene3d/motion/clips/betweenField";
import type { PlayScript } from "@blipit/scene3d/timeline/types";

import type { ActorDraft } from "./actorDraft";

/** The middle of home plate, and how far to the side he goes round it and the catcher. */
const PLATE: GroundPoint = [0, -0.215];
const ASIDE = 1.15;
/** Metres a second, taking his time and at most, and seconds to start and stop. */
const EASY = 1.5;
const BRISK = 3.4;
const STARTS = 0.4;
/** Seconds of the movement until the brush is back in the bag and he is upright: then he goes. */
const LASTS = HOLDS_BRUSH.until + 0.15;

const lengthOf = (route: readonly GroundPoint[]): number =>
  route.slice(1).reduce((sum, at, i) => sum + distance(route[i], at), 0);

/**
 * The plate umpire goes round to the front of home plate, turns his back to the field as umpires
 * do, brushes the plate and goes back to his post. Returns when he is there and while the brush is
 * at work, or null if there is no time for it.
 */
export const brushPlate = (
  umpire: ActorDraft,
  post: { at: GroundPoint; yaw: number },
  { start, deadline, batter }: { start: number; deadline: number; batter: "L" | "R" },
): { back: number; brushed: NonNullable<PlayScript["brushed"]> } | null => {
  const from = umpire.where(start).at;
  // A right-handed hitter stands on the third base side, and comes from there or goes there.
  const side = batter === "R" ? ASIDE : -ASIDE;
  // Facing the catcher, so his own directions are the field's.
  const spot: GroundPoint = [
    PLATE[0] - SWEEPS_AT.x * umpire.scale,
    PLATE[1] - SWEEPS_AT.z * umpire.scale,
  ];
  const round: GroundPoint[] = [
    [side, 1.3],
    [side * 0.95, -0.5],
  ];
  // From the field he comes straight to it.
  const there = from[1] < spot[1] - 0.5 ? [spot] : [...round, spot];
  const back = [...round].reverse().concat([post.at]);
  const ways = [lengthOf([from, ...there]), lengthOf([spot, ...back])];
  const left = deadline - start - LASTS - 2 * STARTS;
  const pace = Math.max(EASY, (ways[0] + ways[1]) / left);
  if (left <= 0 || pace > BRISK) return null;
  const arrives = start + ways[0] / pace + STARTS;
  umpire.go({ t0: start, t1: arrives, via: there, yaw: 0 });
  const done = umpire.play("umpire_dust", arrives, "stand", { longest: LASTS });
  const home = done + ways[1] / pace + STARTS;
  umpire.go({ t0: done, t1: home, via: back, yaw: post.yaw });
  return { back: home, brushed: { from: arrives + BRUSHES.from, until: arrives + BRUSHES.until } };
};
