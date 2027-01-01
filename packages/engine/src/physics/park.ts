import type { Ballpark, GroundSpot, ParkLayout, SideCorner } from "../contract";
import { atan2, clamp, hypot, PI, radians } from "../math";
import { USUAL_LAYOUT, validLayout } from "./usualPark";

/** Metres between bases. */
export const LEG = 27.432;
const CLEARANCE = 0.4;

const validField = (park: Ballpark): boolean => {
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

const checked = new WeakMap<Ballpark, boolean>();
/** Validate the whole host profile before using any part of it. No partial custom wall. */
export const validPark = (park: Ballpark): boolean => {
  if (!park || typeof park !== "object" || !validField(park)) return false;
  if (park.layout === undefined) return true;
  // A layout has many parts, and this is asked of every ball.
  let isValid = checked.get(park);
  if (isValid === undefined) {
    const usual = fenceDistance(45);
    // The usual side walls reach to where the park's own fence ends.
    const bare = { fence: park.fence };
    const sides = { right: foulCorners(1, bare), left: foulCorners(-1, bare) };
    const poles = { right: park.fence?.at(-1)?.[1] ?? usual, left: park.fence?.[0]?.[1] ?? usual };
    checked.set(park, (isValid = validLayout(park.layout, { poles, sides })));
  }
  return isValid;
};

const layouts = new WeakMap<Ballpark, ParkLayout>();
/** All that is built around a park, whether it says so itself or leaves it as usual. */
export const layoutOf = (park?: Ballpark): ParkLayout => {
  if (!park?.layout || !validPark(park)) return USUAL_LAYOUT;
  const known = layouts.get(park);
  if (known) return known;
  const layout: ParkLayout = { ...USUAL_LAYOUT, ...park.layout };
  layouts.set(park, layout);
  return layout;
};

/** A park that sets its own fence or what is built around it, and describes it rightly. */
export const ownPark = (park?: Ballpark): Ballpark | undefined =>
  park && (park.fence || park.layout) && validPark(park) ? park : undefined;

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
/** Up to here a rail stays where it is, whatever fence the host has. Beyond, it reaches its pole. */
const ANCHOR = 27;
const poleOf = (side: number, shape?: NonNullable<Ballpark["fence"]>): number =>
  shape ? (side < 0 ? shape[0]! : shape[shape.length - 1]!)[1] : fenceDistance(45);

/** Metres beside a dugout over which the wall to plan with moves out to its rail. */
const BESIDE_DUGOUT = 2.5;
/** How far in front of the wall the rail of a dugout stands there. */
const railAhead = (along: number, { up, half, ahead }: ParkLayout["dugouts"]): number =>
  ahead * clamp(1 - (Math.abs(along - up) - half) / BESIDE_DUGOUT, 0, 1);

const cornersOf = (side: number, park?: Ballpark): readonly SideCorner[] =>
  layoutOf(park).sides[side < 0 ? "left" : "right"];
/** The usual side walls are stretched to where a park's own fence ends. Its own are as it says. */
const isStretched = (park?: Ballpark): boolean => layoutOf(park).sides === USUAL_LAYOUT.sides;

/** The corners of a side wall as metres up the foul line and outside it, from the pole on. */
export const foulCorners = (side: number, park?: Ballpark): SideCorner[] => {
  const corners = cornersOf(side, park);
  if (!isStretched(park)) return [...corners];
  const stretch = (poleOf(side, profile(park)) - ANCHOR) / (fenceDistance(45) - ANCHOR);
  return corners.map(([up, out]) => [up > ANCHOR ? ANCHOR + (up - ANCHOR) * stretch : up, out]);
};
/** Metres from the plate to the wall right behind it. */
export const backstopOf = (park?: Ballpark): number => cornersOf(1, park).at(-1)![1];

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
  const corners = cornersOf(x, park);
  if (up < 0) return corners[corners.length - 1]![1] - hypot(x, z);
  const own = !isStretched(park);
  // Beyond the 27 m rail post, stretch this side's rail to its pole.
  const shape = up > ANCHOR && !own ? profile(park) : undefined;
  const standard = own ? poleOf(x, profile(park)) : fenceDistance(45);
  if (shape) up = ANCHOR + ((up - ANCHOR) * (standard - ANCHOR)) / (poleOf(x, shape) - ANCHOR);
  // The high end piece runs from the pole to the first corner of the rail.
  const [last, first] = corners[0]!;
  // Of a park's own side wall it stops at that corner: carried on, it would cut off a wider rail.
  const along = own ? Math.min(out, first) : out;
  const end = standard - ((standard - last) * along) / first - up;
  const next = corners.findIndex(([far]) => far <= up);
  if (next <= 0) return Math.min(first - out, end);
  const [far, wide] = corners[next - 1]!;
  const [near, wider] = corners[next]!;
  const rail = wide + ((far - up) / (far - near)) * (wider - wide) - out;
  return Math.min(rail - railAhead(up, layoutOf(park).dugouts), end);
};
/** Metres from the face of a wall to its back. A ball that is past that has left the park. */
export const BEHIND = 0.3;

/** Between a foul pole and the first corner of the side wall, which is as high as the fence. */
const isAtPole = ([x, z]: GroundSpot, park?: Ballpark): boolean =>
  (Math.abs(x) - z) * Math.SQRT1_2 > foulCorners(x, park)[0]![0];

/** How high the wall is where a ball crosses it. */
export const wallHeight = (spot: GroundSpot, park?: Ballpark): number =>
  isFair(spot) || isAtPole(spot, park)
    ? (section(sprayOf(spot), park)?.height ?? FENCE_HEIGHT)
    : layoutOf(park).railHeight;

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
/** A local plane for a shove within one stride of the fence or a rail. */
export const wallForContact = (spot: GroundSpot, park?: Ballpark) => {
  if (isSurelyIn(spot[0], spot[1], park)) return;
  const gap = roomAt(spot, park) - CLEARANCE;
  if (gap > 1) return;
  const normal = intoWall(spot, park);
  const at: GroundSpot = [spot[0] + normal[0] * gap, spot[1] + normal[1] * gap];
  return { at, normal };
};

/** The nearest place inside the wall, with room for a person. */
export const insidePark = (spot: GroundSpot, park?: Ballpark): GroundSpot => {
  if (isSurelyIn(spot[0], spot[1], park)) return spot;
  const over = CLEARANCE - roomAt(spot, park);
  if (over <= 0) return spot;
  const [nx, nz] = intoWall(spot, park);
  const corrected: GroundSpot = [spot[0] - nx * over, spot[1] - nz * over];
  // The standard foul rails also have sharp joins. If the first correction
  // leaves a player against the next panel, clear only the remaining overlap.
  // Starting the radial search from the original step can pull him far down the rail.
  if (roomAt(corrected, park) < CLEARANCE - 1e-8) {
    let lo = 0,
      hi = 1;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (roomAt([corrected[0] * mid, corrected[1] * mid], park) >= CLEARANCE) lo = mid;
      else hi = mid;
    }
    return [corrected[0] * lo, corrected[1] * lo];
  }
  return corrected;
};
