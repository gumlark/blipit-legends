import type R from "@dimforge/rapier3d-compat";
import type { World } from "@dimforge/rapier3d-compat";

/**
 * The physics engine, once it is loaded and started. The app hands it in, and nothing in here ever
 * imports it, so that a page has one of them and a picture can do without.
 */
export type Rapier = typeof R;

/** What the picture's worlds agree on: metres, kilograms and seconds, with up along y. */
export const GRAVITY = { x: 0, y: -9.81, z: 0 } as const;
/** Seconds of one step at most, unless a picture would need more than `MOST_STEPS`. */
export const STEP = 1 / 60;
export const MOST_STEPS = 4;
/** In how many equal steps a picture's time goes by. */
export const stepsIn = (seconds: number): number =>
  Math.min(MOST_STEPS, Math.max(1, Math.ceil(seconds / STEP - 1e-6)));

/** Air pushes with its speed squared: metres per second squared, for each (metre a second)². */
export const DRAG = 0.2;

/** Times that a step is solved, so that neither joints nor their limits give. */
const SOLVED = 8;
/** Rapier's margins are for things of this many metres. */
const USUAL_SIZE = 0.2;

export const newWorld = (rapier: Rapier): World => {
  const world = new rapier.World({ ...GRAVITY });
  world.numSolverIterations = SOLVED;
  world.lengthUnit = USUAL_SIZE;
  return world;
};

/** Who meets whom: a mask of what something is, above a mask of what it meets. */
const HAIR = 1;
const BEARD = 2;
const SKULL = 4;
const SHIRT = 8;
const meeting = (is: number, meets: number): number => ((is << 16) | meets) >>> 0;
export const HAIR_MEETS = meeting(HAIR, SKULL | SHIRT);
export const BEARD_MEETS = meeting(BEARD, SHIRT);
export const SKULL_MEETS = meeting(SKULL, HAIR);
export const SHIRT_MEETS = meeting(SHIRT, HAIR | BEARD);
