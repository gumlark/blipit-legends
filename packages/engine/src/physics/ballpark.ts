import type { Ballpark, BallSurface, GroundSpot, Weather } from "../contract";
import { cos, radians, sin } from "../math";
import type { Vector } from "./batPhysics";
import { GROUND_OF, isDirt, WALL } from "./environment";
import {
  BAG_AT,
  fenceDistance,
  railCorners,
  roomAt,
  sprayOf,
  validPark,
  wallHeight,
} from "./field";
import { BALL_MASS, dot, RADIUS } from "./impact";
import { MOUND } from "./mound";
import { acceleration, airAt } from "./pitchFlight3d";
import type { Surface, Thing, WallLine } from "./solid";
import { dragOf, ROLL } from "./spinningPath";

/** The baseball for whoever moves it. The bounce and grip of every surface were measured with it. */
export const baseball = (weather?: Weather) => {
  const [windX, windZ] = weather?.wind ?? [0, 0];
  const densityFactor = airAt(weather?.celsius ?? 22.2);
  return {
    radius: RADIUS,
    mass: BALL_MASS,
    bounce: 1,
    grip: 1,
    /** Gravity, drag, lift and wind, in m/s². `height` is that of its underside. */
    pull: (velocity: Vector, height: number, spin: Vector): Vector =>
      acceleration(
        velocity,
        height,
        { spin, windX, windZ, densityFactor },
        dragOf(Math.sqrt(dot(velocity, velocity))),
      ),
  };
};

const surfaceOf = ({ restitution, friction, pace }: BallSurface): Surface => ({
  bounce: restitution,
  grip: friction,
  ...(pace !== undefined && { pace }),
});

/** Half the width of a base, and its height. The app draws the same. */
const BASE_HALF = 0.2286;
const BASE_HEIGHT = 0.064;
/**
 * Rubber over padding, a little livelier than the padded wall. An estimate: nobody seems to have
 * measured how a baseball leaves one.
 */
const BASE = { bounce: 0.42, grip: 0.5 };
/** Turned by 45 degrees, so that two of its sides run along the base paths. */
const EIGHTH = { x: 0, y: sin(radians(22.5)), z: 0, w: cos(radians(22.5)) };

/** First, second and third. All of first and third is in fair ground, second is on its corner. */
const BASES: readonly Thing[] = ([1, 2, 3] as const).map((bag) => {
  const [x, z] = BAG_AT[bag];
  const inward = BASE_HALF * Math.SQRT2 * (bag === 1 ? -1 : bag === 3 ? 1 : 0);
  return {
    id: `base ${bag}`,
    kind: "base",
    pose: { position: { x: x + inward, y: BASE_HEIGHT / 2, z }, turn: EIGHTH },
    parts: [
      {
        shape: { kind: "box", half: { x: BASE_HALF, y: BASE_HEIGHT / 2, z: BASE_HALF } },
        surface: BASE,
      },
    ],
  };
});

/**
 * From the plate every part of the wall can be seen, so one distance for each direction is enough.
 * `farthest` is any distance that is behind all of it.
 */
const wallAt = (degrees: number, farthest: number, park?: Ballpark): GroundSpot => {
  const angle = radians(degrees);
  const at = (far: number): GroundSpot => [far * sin(angle), -far * cos(angle)];
  let [near, far] = [0, farthest];
  for (let i = 0; i < 40; i++) {
    const middle = (near + far) / 2;
    if (roomAt(at(middle), park) > 0) near = middle;
    else far = middle;
  }
  return at(near);
};

/** Directions in degrees from center field at which one straight piece of wall ends and the next begins. */
const corners = (park?: Ballpark): number[] => {
  const angles = new Set<number>([-180]);
  // The fence is round, in pieces that stray 3 cm from the curve at most. So is the backstop.
  for (let angle = -45; angle <= 45; angle += 2.5) angles.add(angle);
  for (const [angle] of park?.fence ?? []) angles.add(angle);
  for (const side of [1, -1]) {
    // Just beside the pole the fence ends, and the rail begins a few steps farther out.
    for (const angle of [45.01, 46, 47]) angles.add(side * angle);
    for (const spot of railCorners(park)) angles.add(side * sprayOf(spot));
    for (let angle = 150; angle < 180; angle += 7.5) angles.add(side * angle);
  }
  return [...angles].sort((a, b) => b - a);
};

const build = (park?: Ballpark) => {
  const angles = corners(park);
  // Foul ground never goes out as far as the fence, in any park.
  const fair = angles.filter((angle) => Math.abs(angle) <= 45);
  const farthest = 1 + Math.max(...fair.map((angle) => fenceDistance(angle, park)));
  const spots = angles.map((angle) => wallAt(angle, farthest, park));
  const surface = surfaceOf(park?.wall ?? WALL);
  const grass = surfaceOf(park?.ground ?? GROUND_OF.grass);
  const dirt = surfaceOf(park?.dirt ?? GROUND_OF.dirt);
  return {
    /** Metres a second that a rolling ball loses every second. */
    roll: ROLL,
    /** With the field on their left. */
    walls: spots.map((from, i): WallLine => {
      const to = spots[(i + 1) % spots.length]!;
      const middle: GroundSpot = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      return { id: `wall ${i}`, kind: "wall", from, to, height: wallHeight(middle, park), surface };
    }),
    hills: [MOUND],
    /** Whatever else stands in the park. */
    things: BASES,
    surfaceAt: (x: number, z: number) => (isDirt([x, z], park) ? dirt : grass),
  };
};

const USUAL = build();
const built = new WeakMap<Ballpark, ReturnType<typeof build>>();
/** The field, and the wall around it, as shapes and surfaces for whoever moves the ball. */
export const placeOf = (park?: Ballpark): ReturnType<typeof build> => {
  if (!park || !validPark(park)) return USUAL;
  let place = built.get(park);
  if (!place) built.set(park, (place = build(park)));
  return place;
};
