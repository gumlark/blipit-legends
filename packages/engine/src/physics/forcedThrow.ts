import type { ForcedThrowName, Hand, Triple } from "../contract";
import { cos, sin } from "../math";
import type { Vector } from "./batPhysics";

/**
 * A pitch that muscles and fingers threw, worked out offline: how the ball leaves the hand. Metres
 * from the middle of the rubber on the mound, for somebody 183 cm tall; metres and radians a second.
 */
interface Leaves {
  kind: "fastball" | "curveball";
  at: Triple;
  velocity: Triple;
  spin: Triple;
}

/** By name, as recorded in `packages/scene3d/src/motion/throws`, where the body that threw them is. */
export const FORCED_THROWS: Record<ForcedThrowName, Leaves> = {
  "forces-fastball": {
    kind: "fastball",
    at: [-0.6817, 1.5014, 1.7891],
    velocity: [4.844, -1.7029, 40.1901],
    spin: [-163.8831, -102.3087, 22.6536],
  },
  "forces-curveball": {
    kind: "curveball",
    at: [-0.5048, 1.5525, 1.7721],
    velocity: [2.3949, 0.9852, 35.4184],
    spin: [126.2509, 100.339, 205.4449],
  },
};

export interface Faced {
  throws: Hand;
  heightCm?: number;
  /** Radians the pitcher faces farther toward first base than home. */
  facing: number;
}

/**
 * The same throw by somebody who faces another way: gravity and the ground don't care which way that
 * is, so the whole of it turns along. Someone taller lets go higher and farther ahead, just as fast.
 */
export const leavesHand = (
  name: ForcedThrowName,
  { throws, heightCm = 183, facing }: Faced,
): { at: Vector; velocity: Vector; spin: Vector } => {
  const { at, velocity, spin } = FORCED_THROWS[name];
  const size = heightCm / 183;
  const mirror = throws === "R" ? 1 : -1;
  const [s, c] = [sin(facing), cos(facing)];
  const turned = (x: number, y: number, z: number): Vector => ({
    x: x * c + z * s,
    y,
    z: z * c - x * s,
  });
  return {
    at: turned(mirror * at[0] * size, at[1] * size, at[2] * size),
    velocity: turned(mirror * velocity[0], velocity[1], velocity[2]),
    // In a mirror things turn the other way about the two axes that lie in it.
    spin: turned(spin[0], mirror * spin[1], mirror * spin[2]),
  };
};
