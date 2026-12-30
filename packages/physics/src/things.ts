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
  /** The share of a sideways push that it gives back once it grips, as spin and speed. A `strike`
   * uses it. None if left out. */
  sideways?: number;
}

export interface Surface {
  bounce: number;
  grip: number;
  /**
   * For ground that yields: speed after a hop over speed before it, for a ball without spin at
   * `PACE_SPEED` and 30 degrees. Bounce and grip alone would leave it more. Absent for hard things.
   */
  pace?: number;
  /**
   * For padding that the ball sinks into: the most of its speed that a blow leaves it, 0 to 1, in
   * whatever direction. Bounce and grip alone would let it glance off almost as fast as it came.
   */
  leaves?: number;
}

/** A quaternion. Whoever makes one from an angle uses a sine that is the same in every browser. */
export interface Turn extends Vector {
  w: number;
}

/** Where something is and how it is turned. */
export interface Pose {
  position: Vector;
  turn?: Turn;
}

/** All solid, because a ball that got through a bare sheet of triangles would stay behind it. */
export type Shape =
  | { kind: "box"; half: Vector }
  | { kind: "ball"; radius: number }
  | { kind: "capsule"; from: Vector; to: Vector; radius: number }
  /** The smallest shape without a dent that holds all points. */
  | { kind: "hull"; points: readonly Vector[] };

/** One piece of a thing, placed and turned as seen from the thing itself. */
export interface Part {
  shape: Shape;
  pose?: Pose;
  surface: Surface;
}

/** Tells one thing from another. `kind` is for the rules, such as "wall"; no two share an `id`. */
export interface Name {
  id: string;
  kind: string;
}

/** Something hard that a ball can strike and that never moves. */
export interface Thing extends Name {
  parts: readonly Part[];
  /** Absent for a thing whose parts are placed in the world as they are. */
  pose?: Pose;
  /** Seconds after which it is gone, for something that only stands there at first. */
  until?: number;
}

/**
 * Something hard that moves by itself, whatever strikes it, like an animated arm. Rapier takes its
 * speed from the way it goes, so a ball gets that speed as well.
 */
export interface Mover extends Name {
  parts: readonly Part[];
  /** Where it is, that long after the ball was let go. The same question gets the same answer. */
  poseAt: (seconds: number) => Pose;
}

/** Ground that is higher than the rest. A ball bounces and rolls on it as it does on the flat. */
export interface Hill {
  /** From above, a circle that all of it is in. */
  middle: Vector;
  radius: number;
  /** Metres above the flat ground, 0 outside the circle. */
  heightAt: (x: number, z: number) => number;
}

export interface Place {
  surfaceAt: (x: number, z: number) => Surface;
  /** How fast a rolling ball slows down, m/s each second. */
  roll: number;
  hills?: readonly Hill[];
  /** In a fixed order: with another one, the same throw can come out differently. */
  things: readonly Thing[];
}
