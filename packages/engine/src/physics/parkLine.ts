import type { Ballpark, GroundSpot } from "../contract";
import { atan2, cos, hypot, PI, radians, sin } from "../math";
import { backstopOf, fenceDistance, foulCorners } from "./park";

/**
 * The foot of the wall around the field as one closed line, for whatever stands on it or behind it.
 * It starts at straightaway center and runs by way of right field, the backstop and left field.
 * A place is a distance `u` along the line and metres `out` from it, away from the field.
 */
interface Corner {
  u: number;
  x: number;
  z: number;
  /** Unit direction away from the field. */
  nx: number;
  nz: number;
}

export interface ParkLine {
  corners: readonly Corner[];
  length: number;
  at: (u: number, out: number) => GroundSpot;
  /** Where the fence is, by degrees from center field. */
  fenceAt: (degrees: number) => number;
  /** Behind the plate. */
  plate: number;
}

const FENCE_STEPS = 40;
const RAIL_STEP = 3;
const BACK_STEPS = 14;
/** Metres. The last piece before the half circle stays whole up to here. */
const SHORT = 5;
/** A sharper corner than this gets a fan of directions, so that the stands go around it. */
const SHARP = 0.35;
const FAN = 6;
/** Metres of `u` that a fan is given for every radian. */
const PER_RADIAN = 10;

/** One half of the park, from center field to right behind the plate. `side` is 1 for right field. */
const halfOf = (side: 1 | -1, park?: Ballpark): GroundSpot[] => {
  const spots: GroundSpot[] = [];
  const degrees = Array.from({ length: FENCE_STEPS + 1 }, (_, i) => (i * 45) / FENCE_STEPS);
  // A corner in a host's own fence stays a corner.
  for (const [angle] of park?.fence ?? [])
    if (angle * side > 0 && !degrees.includes(angle * side)) degrees.push(angle * side);
  for (const angle of degrees.sort((a, b) => a - b)) {
    const far = fenceDistance(angle * side, park);
    spots.push([side * sin(radians(angle)) * far, -cos(radians(angle)) * far]);
  }
  const foul = foulCorners(side, park);
  foul.forEach(([up, out], i) => {
    const [nextUp, nextOut] = foul[i + 1] ?? [up, out];
    // The way that things lean out from the wall changes along these.
    const metres = hypot(nextUp - up, nextOut - out);
    const isLong = i < foul.length - 2 || metres > SHORT;
    const steps = isLong ? Math.max(1, Math.round(metres / RAIL_STEP)) : 1;
    for (let k = 0; k < steps; k++) {
      const [s, d] = [up + ((nextUp - up) * k) / steps, out + ((nextOut - out) * k) / steps];
      spots.push([side * (s + d) * Math.SQRT1_2, (d - s) * Math.SQRT1_2]);
    }
  });
  const back = backstopOf(park);
  for (let i = 1; i <= BACK_STEPS; i++) {
    const angle = (PI * 3) / 4 + ((i / BACK_STEPS) * PI) / 4;
    spots.push([side * sin(angle) * back, -cos(angle) * back]);
  }
  return spots;
};

const cornersOf = (loop: readonly GroundSpot[]): Corner[] => {
  const count = loop.length;
  const edges = loop.map(([x, z], i) => {
    const [bx, bz] = loop[(i + 1) % count]!;
    const length = hypot(bx - x, bz - z);
    return { nx: (bz - z) / length, nz: -(bx - x) / length, length };
  });
  const corners: Corner[] = [];
  let u = 0;
  for (let i = 0; i <= count; i++) {
    const [x, z] = loop[i % count]!;
    const [before, after] = [edges[(i - 1 + count) % count]!, edges[i % count]!];
    const turn = atan2(
      before.nx * after.nz - before.nz * after.nx,
      before.nx * after.nx + before.nz * after.nz,
    );
    const fan = Math.abs(turn) > SHARP ? FAN : 0;
    for (let k = 0; k <= fan; k++) {
      const angle = atan2(before.nz, before.nx) + turn * (fan ? k / fan : 0.5);
      corners.push({ u, x, z, nx: cos(angle), nz: sin(angle) });
      if (k < fan) u += Math.abs(turn / fan) * PER_RADIAN;
    }
    if (i < count) u += after.length;
  }
  return corners;
};

const lineOf = (park?: Ballpark): ParkLine => {
  const right = halfOf(1, park);
  const left = halfOf(-1, park).slice(1, -1).reverse();
  const corners = cornersOf([...right, ...left]);
  const { length: count } = corners;
  const length = corners[count - 1]!.u;
  const at = (u: number, out: number): GroundSpot => {
    const along = ((u % length) + length) % length;
    let [low, high] = [0, count - 1];
    while (high - low > 1) {
      const mid = (low + high) >> 1;
      if (corners[mid]!.u <= along) low = mid;
      else high = mid;
    }
    const [a, b] = [corners[low]!, corners[high]!];
    const t = b.u > a.u ? (along - a.u) / (b.u - a.u) : 0;
    const [nx, nz] = [a.nx + (b.nx - a.nx) * t, a.nz + (b.nz - a.nz) * t];
    const size = hypot(nx, nz) || 1;
    return [a.x + (b.x - a.x) * t + (nx / size) * out, a.z + (b.z - a.z) * t + (nz / size) * out];
  };
  const fenceAt = (degrees: number): number => {
    const angles = corners.map(({ x, z }) => (atan2(x, -z) * 180) / PI);
    const step = degrees < 0 ? -1 : 1;
    // From center field to the pole on that side.
    for (let i = degrees < 0 ? count - 1 : 0; ; i += step) {
      const [a, b] = [angles[i]!, angles[i + step]!];
      if (step * b < step * degrees) continue;
      const t = (degrees - a) / (b - a);
      return corners[i]!.u + (corners[i + step]!.u - corners[i]!.u) * t;
    }
  };
  const plate = corners.reduce((a, b) => (b.z > a.z ? b : a)).u;
  return { corners, length, at, fenceAt, plate };
};

const standard = lineOf();
const others = new WeakMap<Ballpark, ParkLine>();

/** The wall line of a park. A host's own fence or side walls move it, and everything behind it. */
export const parkLine = (park?: Ballpark): ParkLine => {
  if (!park?.fence && !park?.layout) return standard;
  let line = others.get(park);
  if (!line) others.set(park, (line = lineOf(park)));
  return line;
};

const LONGEST = 20;

/**
 * Cuts a stretch of the line into straight pieces, which are at most `within` metres away from it at
 * `out` metres behind it. Returns the ends, first and last included.
 */
export const straights = (
  line: ParkLine,
  { from, to }: { from: number; to: number },
  { out, within }: { out: number; within: number },
): number[] => {
  // A stretch through center field begins below zero.
  const between = [-line.length, 0]
    .flatMap((round) => line.corners.map(({ u }) => u + round))
    .filter((u) => u > from + 1e-6 && u < to - 1e-6);
  const stops = [from, ...between, to];
  const ends = [from];
  let start = 0;
  while (start < stops.length - 1) {
    let next = start + 1;
    while (next + 1 < stops.length) {
      const [ax, az] = line.at(stops[start]!, out);
      const [bx, bz] = line.at(stops[next + 1]!, out);
      const length = hypot(bx - ax, bz - az);
      const isStraight = stops.slice(start + 1, next + 1).every((u) => {
        const [x, z] = line.at(u, out);
        return Math.abs((x - ax) * (bz - az) - (z - az) * (bx - ax)) <= within * length;
      });
      if (!isStraight || length > LONGEST) break;
      next++;
    }
    ends.push(stops[next]!);
    start = next;
  }
  return ends;
};
