import type { Ballpark, Weather } from "../contract";
import { cos, radians, sin } from "../math";
import type { Vector } from "./batPhysics";
import { GROUND_OF, isDirt, surfaceOf } from "./environment";
import { BAG_AT, validPark } from "./field";
import { BALL_MASS, dot, RADIUS } from "./impact";
import { MOUND } from "./mound";
import { parkThings } from "./parkThings";
import { acceleration, airAt } from "./pitchFlight3d";
import type { Thing } from "./solid";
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

const build = (park?: Ballpark) => {
  const grass = surfaceOf(park?.ground ?? GROUND_OF.grass);
  const dirt = surfaceOf(park?.dirt ?? GROUND_OF.dirt);
  return {
    /** Metres a second that a rolling ball loses every second. */
    roll: ROLL,
    hills: [MOUND],
    /** The bases, and everything that stands in the park. */
    things: [...BASES, ...parkThings(park)],
    surfaceAt: (x: number, z: number) => (isDirt([x, z], park) ? dirt : grass),
  };
};

const USUAL = build();
const built = new WeakMap<Ballpark, ReturnType<typeof build>>();
/** The field, and all that stands on and around it, as shapes and surfaces for whoever moves the ball. */
export const placeOf = (park?: Ballpark): ReturnType<typeof build> => {
  if (!park || !validPark(park)) return USUAL;
  let place = built.get(park);
  if (!place) built.set(park, (place = build(park)));
  return place;
};
