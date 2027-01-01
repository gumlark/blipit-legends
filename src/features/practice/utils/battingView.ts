import type { CameraView } from "@blipit/broadcast/renderer/scene/BroadcastScene";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { openSide } from "@blipit/scene3d/field/practiceNets";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

/** The side that somebody hits from. Before the pitch they may still be on the way there. */
export const sideOf = ({ segments }: ActorTrack) =>
  segments.findLast(({ motion }) => motion.startsWith("bat_"))?.params?.side;

/** Which side of the plate the hitter stands on; a right-handed one on the lower side of x. */
export const standsOf = ({ actors }: PlayScript): 1 | -1 => {
  const batter = actors.find(({ role }) => role === "batter");
  return batter && sideOf(batter) === "L" ? 1 : -1;
};

/** Behind the plate and a little to the open side of the hitter, who stays in the picture. */
export const battingView = (shape: number, stands: 1 | -1): CameraView => {
  if (shape < 0.8)
    return { at: [0.25 * stands, 1.7, 5], to: [0.2 * stands, 1.15, -3], fov: 44, shift: 0.06 };
  return { at: [0, 1.5, 3.1], to: [0, 0.95, -3], fov: shape > 1.9 ? 31 : 33 };
};

/** Metres that the biggest cone is high and wide to either side, with the ball's own size on top. */
const CONE = { high: 0.95, wide: 0.5 };
/** The way of a low pitch: how high and how far to either side, when let go and over the plate. */
const LET_GO = { z: -16.5, high: 1.7, wide: 1 };
const AT_PLATE = { z: 0, high: 0.3, wide: 0.4 };
const STEPS = 24;

/**
 * Whether a cone there would hide the pitch or the strike zone, on a phone or a wide screen. Behind
 * the ball it is as bad as in front of it: both are white.
 */
export const hidesThePitch = ([x, y, z]: Vec3): boolean =>
  z > LET_GO.z &&
  [battingView(0.5, 1), battingView(0.5, -1), battingView(1.8, 1)].some(({ at: eye }) =>
    Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS).some((k) => {
      const ball = LET_GO.z + (AT_PLATE.z - LET_GO.z) * k;
      if (z >= eye[2]) return false;
      // How far along the line of sight the cone stands, and where that line passes it.
      const along = (eye[2] - z) / (eye[2] - ball);
      const sight = (from: number, to: number) => from + (to - from) * along;
      const wide = LET_GO.wide + (AT_PLATE.wide - LET_GO.wide) * k;
      const high = LET_GO.high + (AT_PLATE.high - LET_GO.high) * k;
      const isBeside = x < sight(eye[0], -wide) - CONE.wide || x > sight(eye[0], wide) + CONE.wide;
      const seen = sight(eye[1], high) - y;
      return !isBeside && seen > 0 && seen < CONE.high;
    }),
  );

/** Beside the mound, on the coach who comes up to the basket and pours. `arm` is the pitcher's. */
export const refillView = (shape: number, arm: "L" | "R"): CameraView => {
  const side = openSide(arm);
  const isTall = shape < 0.8;
  return {
    at: [side * 3, 2.1, isTall ? -12 : -13.2],
    // High enough for their heads to stay below what came of the last pitch.
    to: [side * 0.95, isTall ? 1.3 : 1.45, -18.7],
    fov: isTall ? 40 : 34,
    shift: 0,
  };
};

/** Degrees of the picture while the camera flies. */
const CHASES = 42;

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];

/** A ball nearer than this would swing the camera round. */
const NEAREST = 9;
/** Metres that the camera flies behind the ball and above it. */
const BEHIND = 6;
const ABOVE = 2.2;
/** How fast it gets there and how fast it turns, in shares of what is left in a second.
 * Any slower and a high fly drops out of the picture's middle, under the words. */
const FLIES = 5;
const TURNS = 18;

/** Degrees a second that the picture turns at most, and seconds until it turns that fast. */
const QUICKEST = 110;
const EASES_IN = 0.4;

const lengthOf = ([x, y, z]: Vec3): number => Math.hypot(x, y, z);
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = ([x, y, z]: Vec3, k: number): Vec3 => [x * k, y * k, z * k];

/** From one direction towards another, by no more than so many radians. As long as `to`. */
const turnTo = (from: Vec3, to: Vec3, most: number): Vec3 => {
  const metres = lengthOf(to);
  const [a, b] = [times(from, 1 / lengthOf(from)), times(to, 1 / metres)];
  const angle = Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  if (angle <= most) return to;
  const parts = [Math.sin(angle - most), Math.sin(most)].map((v) => (v * metres) / Math.sin(angle));
  return minus(times(a, parts[0]!), times(b, -parts[1]!));
};

/** Metres that the camera keeps above the ground, and above the hands of the people in the seats. */
const OVER_GROUND = 1;
const OVER_HANDS = 1.2;
/** Metres behind the fence up to which there is ground to see, where nobody sits. */
const GROUND_ENDS = 13;

/** The lowest that the camera may be somewhere, or null behind the stands, where it can't go. */
const lowest = ([x, , z]: Vec3): number | null => {
  const inside = distanceToWall(x, z);
  const hands = inside < 0 ? handsNear(x, z) : null;
  if (hands) return hands[1] + OVER_HANDS;
  return inside < -GROUND_ENDS ? null : groundHeight(x, z) + OVER_GROUND;
};

/** Over the ground, the grass and the seats, and never behind the stands. */
const keptOver = (at: Vec3, was: Vec3): Vec3 => {
  const least = lowest(at);
  if (least !== null) return [at[0], Math.max(least, at[1]), at[2]];
  return [was[0], Math.max(lowest(was) ?? 0, at[1]), was[2]];
};

/** As far down the picture as the ball that the camera follows should be, in what is left free. */
const BALL_AT = 0.6;
/** How far up the picture goes, so that the words in the lowest `covered` share don't hide the ball. */
export const liftOver = (covered: number): number =>
  Math.min(0.25, Math.max(0, 0.5 - BALL_AT * (1 - covered)));

/** Flies after a ball that was hit, the way it goes. */
export const lookAfter = (
  view: CameraView,
  { ball, seconds, since, lift = 0 }: { ball: Vec3; seconds: number; since: number; lift?: number },
): CameraView => {
  const [x, y, z] = ball;
  const away = Math.hypot(x, z);
  if (away < NEAREST) return view;
  const back = (away - BEHIND) / away;
  const at: Vec3 = [x * back, y * 0.8 + ABOVE, z * back];
  const share = (speed: number) => 1 - Math.exp(-speed * seconds);
  const flown = keptOver(mix(view.at, at, share(FLIES)), view.at);
  const most = ((QUICKEST * Math.PI) / 180) * seconds * Math.min(1, since / EASES_IN);
  const wanted = minus(mix(view.to, ball, share(TURNS)), flown);
  const way = turnTo(minus(view.to, view.at), wanted, most);
  return {
    at: flown,
    to: minus(flown, times(way, -1)),
    fov: view.fov + (CHASES - view.fov) * share(FLIES),
    shift: (view.shift ?? 0) + (lift - (view.shift ?? 0)) * share(FLIES),
  };
};

/** Seconds that the camera takes from a ball it followed back to the plate. */
export const RETURNS = 1.6;
/** Metres that it goes up on the way at most, over the pitcher and his screen. */
const RISES = 7;

/** On the way back to the hitter, `since` seconds after it left. It starts and stops gently. */
export const comeBack = (from: CameraView, still: CameraView, since: number): CameraView => {
  const share = Math.min(1, since / RETURNS);
  if (share === 1) return still;
  const k = share * share * share * (share * (share * 6 - 15) + 10);
  const [x, y, z] = mix(from.at, still.at, k);
  const metres = lengthOf(minus(from.at, still.at));
  const rise = Math.min(RISES, metres * 0.2) * Math.sin(Math.PI * k) ** 2;
  // As far ahead as each other, so that the picture turns as evenly as it moves.
  const ahead = ({ at, to }: CameraView) => {
    const way = minus(to, at);
    return times(way, 1 / lengthOf(way));
  };
  const way = mix(ahead(from), ahead(still), k);
  return {
    at: [x, y + rise, z],
    to: [x + way[0], y + rise + way[1], z + way[2]],
    fov: from.fov + (still.fov - from.fov) * k,
    shift: (from.shift ?? 0) + ((still.shift ?? 0) - (from.shift ?? 0)) * k,
  };
};
