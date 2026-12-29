/**
 * What things are made of. Each kind is described once, and any number of them can be made from it.
 * Lengths in m, mass in kg, time in s, angles in rad. Right-handed, y is up.
 */
export interface Vector {
  x: number;
  y: number;
  z: number;
}

export interface Ball {
  radius: number;
  mass: number;
  /** A surface's bounce and grip are multiplied by these. 1 is the ball it was measured with. */
  bounce: number;
  grip: number;
  /** What the air and gravity do to it, in m/s². `height` is that of its underside. */
  pull: (velocity: Vector, height: number, spin: Vector) => Vector;
}

export interface Surface {
  bounce: number;
  grip: number;
  /**
   * For ground that yields: speed after a hop over speed before it, for a ball without spin at
   * `PACE_SPEED` and 30 degrees. Bounce and grip alone would leave it more. Absent for hard things.
   */
  pace?: number;
}

/** Stands on the ground. Seen from above, a line from one spot to another; its face is on the line. */
export interface Wall {
  from: readonly [x: number, z: number];
  to: readonly [x: number, z: number];
  height: number;
  surface: Surface;
}

export interface Place {
  surfaceAt: (x: number, z: number) => Surface;
  /** How fast a rolling ball slows down, m/s each second. */
  roll: number;
  /** Going from `from` to `to`, the open side is on the left. */
  walls: readonly Wall[];
  /** Metres from here to the nearest wall, or less. It only decides how finely time is cut. */
  room: (x: number, z: number) => number;
}
