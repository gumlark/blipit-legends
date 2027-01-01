import type { Bag, GroundSpot, RunnerNow } from "../contract";
import { clamp } from "../math";
import { fromBase, reachesBase, reachOver } from "./bases";
import type { BatPhysics } from "./batPhysics";
import { runnerSpot } from "./bump";
import { isOnBag, LEG } from "./field";
import { crossingFirst } from "./slide";

// The same toe as a feet-first slide. First and third sit in fair
// territory. Plant the inside shoe one toe radius inside the foul line,
// preserving the full sidestep or deflection rather than aiming at the bag.
const TOE = 0.055;
const inside = TOE * Math.SQRT1_2;
const toe = (bag: Bag, [x, z]: GroundSpot): GroundSpot =>
  bag === 1 ? [x - inside, z - inside] : bag === 3 ? [x + inside, z - inside] : [x, z];

/** The grounded shoe's first touch, in fractions of the sampled interval.
 * Use the same fixed shapes and casts as slides, fielders and loose balls.
 * There is no page or skeleton in this calculation. */
export const shoeTouch = (
  physics: BatPhysics,
  bag: Bag,
  start: GroundSpot,
  end: GroundSpot,
): number | undefined => {
  const from = toe(bag, start);
  const to = toe(bag, end);
  const hit = reachesBase(
    physics,
    bag,
    { from, velocity: [to[0] - from[0], to[1] - from[1]], radius: TOE },
    1,
  );
  return hit === undefined ? undefined : clamp(hit, 0, 1);
};

/** The stride selects the candidate bag, never the verdict. A slide keeps
 * its own solver's contact record until the player gets back up. */
export const onRunnerBase = (
  r: Readonly<RunnerNow>,
  bag: Bag,
  physics?: BatPhysics,
  along = r.along,
  spot?: GroundSpot,
): boolean => {
  if (!spot && r.slide) return r.slide.bag === bag && r.slide.phase === "held";
  if (r.down !== undefined) return false;
  if (
    !(isOnBag(along) && Math.round(along / LEG) === bag) &&
    !(bag === 1 && crossingFirst(r, along))
  )
    return false;
  const at = spot ?? runnerSpot(r, along);
  return physics
    ? shoeTouch(physics, bag, at, at) !== undefined
    : fromBase(toe(bag, at), bag) <= reachOver(bag, TOE);
};
