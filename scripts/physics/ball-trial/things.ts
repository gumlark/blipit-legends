/**
 * What things are made of. Nothing in here knows a rule of baseball.
 * Lengths in m, mass in kg, time in s, angles in rad.
 */

export interface Ball {
  name: string;
  radius: number;
  mass: number;
  /** Bounce and grip against a hard, rough floor. A surface keeps its share of both. */
  bounce: number;
  grip: number;
  /** Drag coefficient of a fast and of a slow ball, and between which speeds it changes. */
  drag: { fast: number; slow: number; from: number; to: number };
  /** How much of a smooth theory's lift its cover makes from spin. */
  lift: number;
}

export interface Surface {
  name: string;
  /** The share of a ball's bounce and grip that is left. */
  bounce: number;
  grip: number;
  /** Speed out over speed in, for a baseball at 31 m/s and 30 degrees without spin. */
  pace?: number;
  /** How fast a rolling ball slows down, m/s each second. */
  roll?: number;
}

/** Mass and radius as in the engine's `impact.ts`, drag as in its `spinningPath.ts`. */
export const BASEBALL: Ball = {
  name: "baseball",
  radius: 0.0368,
  mass: 0.145,
  bounce: 0.55,
  grip: 1,
  drag: { fast: 0.34, slow: 0.446, from: 40, to: 18 },
  lift: 1,
};

/** Ten-inch playground ball. Size and weight are typical ones, the rest is a guess. */
export const KICKBALL: Ball = {
  name: "kickball",
  radius: 0.127,
  mass: 0.4,
  bounce: 0.75,
  grip: 1.2,
  drag: { fast: 0.25, slow: 0.5, from: 20, to: 12 },
  lift: 0.7,
};

/** Fourteen pounds, 8.5 inches. Bounce and grip are guesses. */
export const BOWLING_BALL: Ball = {
  name: "bowling ball",
  radius: 0.108,
  mass: 6.35,
  bounce: 0.3,
  grip: 0.4,
  drag: { fast: 0.2, slow: 0.47, from: 30, to: 20 },
  lift: 0.3,
};

/** Multiplied by the baseball's own numbers, these are the engine's values. */
export const GRASS: Surface = {
  name: "grass",
  bounce: 0.4 / 0.55,
  grip: 0.4,
  pace: 0.378,
  roll: 4.2,
};
export const DIRT: Surface = { name: "dirt", bounce: 1, grip: 0.4, pace: 0.537, roll: 4.2 };
export const WALL: Surface = { name: "wall", bounce: 0.38 / 0.55, grip: 0.4 };
