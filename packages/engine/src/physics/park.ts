import type { Ballpark, GroundSpot } from "../contract";
import { atan2, clamp, hypot, PI, radians } from "../math";

/** Metres between bases. */
export const LEG = 27.432;
const CLEARANCE = 0.4;

/** Validate the whole host profile before using any part of it. No partial custom wall. */
export const validPark = (park: Ballpark): boolean => {
  if (!park || typeof park !== "object" || Array.isArray(park)) return false;
  if (park.turf !== undefined && park.turf !== "synthetic" && park.turf !== "grass") return false;
  const { warningTrackWidth: width, fence } = park;
  if (width !== undefined && (!Number.isFinite(width) || width < 0)) return false;
  for (const surface of [park.ground, park.dirt, park.wall]) {
    if (surface === undefined) continue;
    if (!surface || typeof surface !== "object") return false;
    const { restitution, friction, pace } = surface;
    if (
      !Number.isFinite(restitution) ||
      restitution < 0 ||
      restitution > 1 ||
      !Number.isFinite(friction) ||
      friction < 0 ||
      (pace !== undefined && (!Number.isFinite(pace) || pace <= 0 || pace > 1))
    )
      return false;
  }
  if (fence === undefined) return true;
  if (
    !Array.isArray(fence) ||
    fence.length < 2 ||
    fence[0]?.[0] !== -45 ||
    fence.at(-1)?.[0] !== 45
  )
    return false;
  // A player covering second must still fit between the diamond and the wall.
  const minimum = Math.SQRT2 * LEG + CLEARANCE;
  let previous: (typeof fence)[number] | undefined;
  for (const sample of fence) {
    if (!Array.isArray(sample) || sample.length !== 3) return false;
    const [angle, depth, height] = sample;
    if (
      !Number.isFinite(angle) ||
      !Number.isFinite(depth) ||
      !Number.isFinite(height) ||
      depth <= minimum ||
      height <= 0
    )
      return false;
    if (
      previous &&
      (angle <= previous[0] ||
        !Number.isFinite((depth - previous[1]) / radians(angle - previous[0])))
    )
      return false;
    previous = sample;
  }
  return true;
};

const profile = (park?: Ballpark) => (park?.fence && validPark(park) ? park.fence : undefined);

/** Linear interpolation in spray angle. At a vertex take the segment on its left. */
const section = (degrees: number, park?: Ballpark) => {
  const samples = profile(park);
  if (!samples) return;
  const angle = clamp(degrees, -45, 45);
  for (let i = 1; i < samples.length; i++) {
    const [right, far, high] = samples[i]!;
    if (angle > right) continue;
    const [left, near, low] = samples[i - 1]!;
    const u = (angle - left) / (right - left);
    return {
      distance: near + u * (far - near),
      height: low + u * (high - low),
      slope: (far - near) / radians(right - left),
    };
  }
};

/** Metres to the fence, by degrees from center: 122 to center and 100.6 down the lines. */
export const fenceDistance = (degrees: number, park?: Ballpark): number => {
  const wall = section(degrees, park);
  if (wall) return wall.distance;
  const share = Math.min(1, Math.abs(degrees) / 45);
  return 121.92 - 21.336 * share * share;
};
export const FENCE_HEIGHT = 2.6;
/** The low wall in front of the seats beside the field. */
const RAIL_HEIGHT = 1.1;
/** That wall as metres up the foul line and metres outside it, from the pole to the plate. */
const FOUL_WALL: readonly (readonly [up: number, out: number])[] = [
  [99.6, 5],
  [92, 5.8],
  [75, 8.6],
  [55, 12.4],
  [38, 16],
  [27, 18.1],
  [15, 18.5],
  [5, 18.5],
];
const BACKSTOP = 18.5;

/** Degrees from center field, positive toward first base. */
export const sprayOf = ([x, z]: GroundSpot): number => (atan2(x, -z) * 180) / PI;
/** Between the foul lines, or on one of them. */
export const isFair = ([x, z]: GroundSpot): boolean => -z >= Math.abs(x);

/** Metres left to the wall around the field, below zero for a spot behind it. */
export const roomAt = (spot: GroundSpot, park?: Ballpark): number => {
  const [x, z] = spot;
  if (isFair(spot)) return fenceDistance(sprayOf(spot), park) - hypot(x, z);
  let up = (Math.abs(x) - z) * Math.SQRT1_2;
  const out = (Math.abs(x) + z) * Math.SQRT1_2;
  if (up < 5) return BACKSTOP - hypot(x, z);
  // Beyond the 27 m rail post, stretch this side's rail to its pole. Cap its end
  // at the pole radius. Leave the infield seats and backstop where they are.
  const anchor = 27;
  const shape = up > anchor && profile(park);
  const pole = shape ? (x < 0 ? shape[0]! : shape[shape.length - 1]!)[1] : fenceDistance(45);
  if (shape) up = anchor + ((up - anchor) * (fenceDistance(45) - anchor)) / (pole - anchor);
  const next = FOUL_WALL.findIndex(([far]) => far <= up);
  if (next <= 0) return Math.min(FOUL_WALL[0]![1] - out, pole - hypot(x, z));
  const [far, wide] = FOUL_WALL[next - 1]!;
  const [near, wider] = FOUL_WALL[next]!;
  const rail = wide + ((far - up) / (far - near)) * (wider - wide) - out;
  return shape ? Math.min(rail, pole - hypot(x, z)) : rail;
};
/** Where the wall beside the field changes its direction, on the first-base side. */
export const railCorners = (park?: Ballpark): GroundSpot[] => {
  const fence = profile(park);
  const pole = fence ? fence[fence.length - 1]![1] : fenceDistance(45);
  const anchor = 27;
  const longer = (pole - anchor) / (fenceDistance(45) - anchor);
  return FOUL_WALL.map(([far, out]) => {
    const up = far > anchor ? anchor + (far - anchor) * longer : far;
    return [(up + out) * Math.SQRT1_2, (out - up) * Math.SQRT1_2];
  });
};

/** Metres from the face of a wall to its back. A ball that is past that has left the park. */
export const BEHIND = 0.3;
/** How high the wall is where a ball crosses it. */
export const wallHeight = (spot: GroundSpot, park?: Ballpark): number =>
  isFair(spot)
    ? park?.fence
      ? (section(sprayOf(spot), park)?.height ?? FENCE_HEIGHT)
      : FENCE_HEIGHT
    : RAIL_HEIGHT;

/** Unit direction straight into the wall nearest to a spot. */
export const intoWall = (spot: GroundSpot, park?: Ballpark): GroundSpot => {
  const [x, z] = spot;
  const wall = park?.fence && isFair(spot) ? section(sprayOf(spot), park) : undefined;
  if (wall) {
    const gradient = wall.slope / wall.distance;
    const nx = x + z * gradient,
      nz = z - x * gradient;
    const length = hypot(nx, nz);
    return length > 0 ? [nx / length, nz / length] : [0, -1];
  }
  const dx = roomAt([x - 0.05, z], park) - roomAt([x + 0.05, z], park);
  const dz = roomAt([x, z - 0.05], park) - roomAt([x, z + 0.05], park);
  const length = hypot(dx, dz);
  return length > 0 ? [dx / length, dz / length] : [0, -1];
};

/** Signed room in metres, top height and outward unit normal, for a future park renderer. */
export const boundaryAt = (spot: GroundSpot, park?: Ballpark) => ({
  room: roomAt(spot, park),
  height: wallHeight(spot, park),
  normal: intoWall(spot, park),
});

/** Metres from the fence at which someone with their back to it can climb it. */
const AT_THE_FENCE = 1.4;
/** Is this right in front of the fence, where a foot against it helps a leap? */
export const isAtFence = (spot: GroundSpot, park?: Ballpark): boolean =>
  isFair(spot) &&
  (profile(park) ? roomAt(spot, park) >= 0 : hypot(...spot) > SURELY_IN - AT_THE_FENCE) &&
  roomAt(spot, park) < AT_THE_FENCE;

/** No standard fence is this near, so most spots need no look at the wall. */
const SURELY_IN = 100;
export const isSurelyIn = (x: number, z: number, park?: Ballpark): boolean =>
  !profile(park) && -z >= Math.abs(x) && x * x + z * z < SURELY_IN * SURELY_IN;
/** The nearest place inside the wall, with room for a person. */
export const insidePark = (spot: GroundSpot, park?: Ballpark): GroundSpot => {
  if (isSurelyIn(spot[0], spot[1], park)) return spot;
  const over = CLEARANCE - roomAt(spot, park);
  if (over <= 0) return spot;
  const [nx, nz] = intoWall(spot, park);
  const corrected: GroundSpot = [spot[0] - nx * over, spot[1] - nz * over];
  // Project radially if a sharp corner would push a player through an adjacent panel.
  if (profile(park) && roomAt(corrected, park) < CLEARANCE - 1e-8) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (roomAt([spot[0] * mid, spot[1] * mid], park) >= CLEARANCE) lo = mid;
      else hi = mid;
    }
    return [spot[0] * lo, spot[1] * lo];
  }
  return corrected;
};
