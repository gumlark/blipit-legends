import type { Ballpark, Weather } from "../contract";
import { BASES } from "./bases";
import type { Vector } from "./batPhysics";
import { GROUND_OF, isDirt, surfaceOf } from "./environment";
import { validPark } from "./field";
import { BALL_MASS, dot, RADIUS } from "./impact";
import { MOUND } from "./mound";
import { parkThings } from "./parkThings";
import { acceleration, airAt } from "./pitchFlight3d";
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
