import type { Vector } from "./batPhysics";

/*
 * What a ball can strike, in plain numbers. The engine only describes it, and whoever answers its
 * questions about physics builds it. The shapes are those of `packages/physics/src/things.ts`, which
 * the engine can't import, and the app's adapter doesn't compile when the two differ.
 */

/** A quaternion. Use `sin` and `cos` of `../math` to make one, which are the same in every browser. */
export interface Turn extends Vector {
  w: number;
}

export interface Pose {
  position: Vector;
  turn?: Turn;
}

export type Shape =
  | { kind: "box"; half: Vector }
  | { kind: "ball"; radius: number }
  | { kind: "capsule"; from: Vector; to: Vector; radius: number }
  | { kind: "hull"; points: readonly Vector[] };

/** Shares of its bounce and grip that a surface leaves to the baseball. */
export interface Surface {
  bounce: number;
  grip: number;
  pace?: number;
  /** The most of its speed that padding leaves a ball, 0 to 1. Absent for hard things. */
  leaves?: number;
}

export interface Part {
  shape: Shape;
  pose?: Pose;
  surface: Surface;
}

/** The rules go by `kind`. No two things share an `id`. */
export interface Name {
  id: string;
  kind: string;
}

/** Something hard that never moves. */
export interface Thing extends Name {
  parts: readonly Part[];
  pose?: Pose;
  /** Seconds after which it is gone. */
  until?: number;
}

/** Something hard that moves by itself, `seconds` after the ball was let go. */
export interface Mover extends Name {
  parts: readonly Part[];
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

/** A wall by its line on the ground, seen from above, with the open side on the left. */
export interface WallLine extends Name {
  from: readonly [x: number, z: number];
  to: readonly [x: number, z: number];
  height: number;
  /** The height at which it begins, for one that starts on top of another. */
  bottom?: number;
  depth?: number;
  surface: Surface;
}
