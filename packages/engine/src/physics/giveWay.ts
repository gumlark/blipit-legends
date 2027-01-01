import type { Bag, GroundSpot } from "../contract";
import { hypot } from "../math";
import { BAG_AT, distance } from "./field";

/**
 * GUESS from games on film, metres from the corner where the base paths meet to the middle of whoever
 * covers. His shoe is on the inner edge, and a runner goes by without touching him.
 */
const BESIDE_BAG = 0.95;
/** At home the plate reaches less far into the field. */
const BESIDE_HOME = 0.85;
/** At second he is on the infield side, where a glove gets to the front of the base in time for a tag. */
const BESIDE_SECOND = 0.85;
export const coverSecond = (behind: boolean): GroundSpot => {
  const [x, z] = BAG_AT[2];
  return [x, behind ? z - BESIDE_SECOND : z + BESIDE_SECOND];
};

/**
 * Where somebody stands to cover a bag. It leaves the way free from the last one and to the next.
 * With `from`, he stays on his side of second while a runner is between him and the infield.
 */
export const coverSpot = (bag: Bag, from?: GroundSpot): GroundSpot => {
  const [x, z] = BAG_AT[bag];
  if (bag === 1) return [x - BESIDE_BAG, z];
  if (bag === 3) return [x + BESIDE_BAG, z];
  if (bag === 4) return [x, z - BESIDE_HOME];
  return coverSecond(!!from && from[1] < z);
};

/** A runner as the fielders see him: where he is, and how fast he goes which way. */
export interface OnTheRun {
  at: GroundSpot;
  velocity: GroundSpot;
}
interface Walker {
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
}

/** Metres between two middles at which their arms and shoulders still don't touch. */
export const CLEAR = 0.52;
/** Seconds ahead for which a runner has the ground in front of him to himself. */
const AHEAD = 1.2;
/** Seconds by which a fielder wants to be across before the runner gets there. */
const SPARE = 0.25;

/** Metres ahead in which somebody who stands still matters. */
const ROUND = 5;

/** Around somebody who stands still, by the nearer side. */
const around = (f: Walker, to: GroundSpot | null, at: GroundSpot): GroundSpot | null => {
  const [dx, dz] = [f.x - at[0], f.z - at[1]];
  const far = hypot(dx, dz);
  if (far > ROUND) return to;
  const wide = CLEAR + 0.08;
  const off = (x: number, z: number): GroundSpot => {
    const size = hypot(x, z);
    return size < 0.01
      ? [at[0] + wide, at[1]]
      : [at[0] + (x / size) * wide, at[1] + (z / size) * wide];
  };
  if (!to) return far < CLEAR ? off(dx, dz) : to;
  const [ex, ez] = [to[0] - at[0], to[1] - at[1]];
  const goal = hypot(ex, ez) < CLEAR ? off(ex, ez) : to;
  const [wx, wz] = [goal[0] - f.x, goal[1] - f.z];
  const way = hypot(wx, wz);
  const ahead = -(dx * wx + dz * wz) / Math.max(way, 0.01);
  if (way < 0.05 || ahead <= 0 || ahead >= way) return goal;
  // Where he would come closest to him.
  const [cx, cz] = [dx + (wx / way) * ahead, dz + (wz / way) * ahead];
  if (hypot(cx, cz) >= CLEAR) return goal;
  return hypot(cx, cz) < 0.01 ? off(-wz, wx) : off(cx, cz);
};

/** Is a runner's path between him and a spot? */
const isAcross = (f: Walker, [x, z]: GroundSpot, { at, velocity: [vx, vz] }: OnTheRun): boolean => {
  const pace = hypot(vx, vz);
  if (pace < 0.5) return false;
  const beside = (px: number, pz: number) => ((pz - at[1]) * vx - (px - at[0]) * vz) / pace;
  const [now, then] = [beside(f.x, f.z), beside(x, z)];
  return now * then < 0;
};

/**
 * Where a fielder without a play on the ball goes instead, so that nobody runs into him: the base
 * path belongs to the runner. He stops at its edge until the runner is by, unless he is surely across
 * in time, and leaves it if he is on it.
 */
export const giveWay = (
  f: Walker,
  to: GroundSpot | null,
  runners: readonly OnTheRun[],
): GroundSpot | null => {
  let goes = to;
  let waits = false;
  for (const { at, velocity } of runners) {
    const pace = hypot(velocity[0], velocity[1]);
    if (pace < 0.5) {
      goes = around(f, goes, at);
      continue;
    }
    const [dx, dz] = [f.x - at[0], f.z - at[1]];
    // Along his way and across it.
    const [ux, uz] = [velocity[0] / pace, velocity[1] / pace];
    // Two who run toward each other close in faster.
    const lane = (pace + Math.max(0, -(f.vx * ux + f.vz * uz))) * AHEAD;
    if (hypot(dx, dz) > lane + 4) continue;
    const along = dx * ux + dz * uz;
    const across = dz * ux - dx * uz;
    if (along < -CLEAR || along > lane + CLEAR) continue;
    const spot = (a: number, c: number): GroundSpot => [
      at[0] + a * ux - c * uz,
      at[1] + a * uz + c * ux,
    ];
    const target = goes ?? [f.x, f.z];
    const [tx, tz] = [target[0] - at[0], target[1] - at[1]];
    const [toAlong, toAcross] = [tx * ux + tz * uz, tz * ux - tx * uz];
    const side = (Math.abs(across) > 0.05 ? across : toAcross) < 0 ? -1 : 1;
    if (Math.abs(across) < CLEAR) {
      // On the path: off it by the side that is quicker.
      goes = spot(Math.max(along, 0), side * (CLEAR + 0.25));
      waits = true;
      continue;
    }
    if (!goes || toAcross * side >= CLEAR) continue;
    // His way leads onto the path or over it.
    const apart = Math.abs(across - toAcross);
    const meets = along + ((toAlong - along) * (Math.abs(across) - CLEAR)) / apart;
    if (meets < -CLEAR || meets > lane + CLEAR) continue;
    if (toAcross * side <= -CLEAR) {
      const way = hypot(toAlong - along, toAcross - across) / apart;
      const needs = ((Math.abs(across) + CLEAR) * way) / Math.max(2, f.speed * 0.8);
      if (needs + SPARE < (meets - CLEAR) / pace) continue;
    }
    goes = spot(meets, side * (CLEAR + 0.08));
    waits = true;
  }
  // The runner may turn at a base, so the place to wait there is beside both of his ways.
  const bag = waits && ([1, 2, 3, 4] as const).find((b) => distance(BAG_AT[b], [f.x, f.z]) < 1.6);
  if (!bag) return goes;
  const beside = coverSpot(bag, [f.x, f.z]);
  // On the far side of a path he waits there, and doesn't run over it now.
  return runners.some((r) => isAcross(f, beside, r)) ? goes : beside;
};
