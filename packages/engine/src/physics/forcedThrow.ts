import type { ForcedThrowName, Hand, PitchKind, PlayerId, Triple } from "../contract";
import { cos, sin } from "../math";
import type { Vector } from "./batPhysics";
import { armSlot } from "./pitchStyle";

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
  "forces-curveball": {
    kind: "curveball",
    at: [-0.5048, 1.5525, 1.7721],
    velocity: [2.4001, 0.9873, 35.4951],
    spin: [126.5244, 100.5564, 205.8899],
  },
  "forces-fastball": {
    kind: "fastball",
    at: [-0.6817, 1.5014, 1.7891],
    velocity: [5.0474, -1.7744, 41.878],
    spin: [-170.7657, -106.6053, 23.605],
  },
  "forces-overhand-fastball": {
    kind: "fastball",
    at: [-0.3502, 1.7424, 1.7555],
    velocity: [4.0784, -2.5809, 41.9009],
    spin: [-201.3945, 16.4017, 14.1595],
  },
  "forces-sidearm-fastball": {
    kind: "fastball",
    at: [-0.9616, 1.1537, 1.7163],
    velocity: [5.3473, -0.0189, 40.7363],
    spin: [-77.1573, -184.7661, -8.4786],
  },
  "forces-submarine-fastball": {
    kind: "fastball",
    at: [-0.891, 0.6702, 1.7441],
    velocity: [4.7504, 2.1543, 39.0499],
    spin: [32.534, -193.7233, -12.3302],
  },
};

/**
 * How a pitcher's arm comes round. Everybody's upper arm stays about square to his trunk; the lower
 * he throws from, the less the trunk leans away from the arm, and a submariner leans toward it.
 */
export type ArmForm = "overhand" | "three-quarter" | "sidearm" | "submarine";

/** From who he is, by the height that he lets every pitch go from: about 3 in 100 are submariners. */
export const armFormOf = (id: PlayerId): ArmForm => {
  const slot = armSlot(id);
  if (slot > 0.5) return "overhand";
  if (slot > -0.65) return "three-quarter";
  return slot > -0.99 ? "sidearm" : "submarine";
};

const THROWS: Record<ArmForm, Partial<Record<PitchKind, ForcedThrowName>>> = {
  overhand: { fastball: "forces-overhand-fastball" },
  "three-quarter": { fastball: "forces-fastball", curveball: "forces-curveball" },
  sidearm: { fastball: "forces-sidearm-fastball" },
  submarine: { fastball: "forces-submarine-fastball" },
};
/** The throw by muscles and fingers that this pitcher has for a pitch, if it has been worked out. */
export const forcedThrowOf = (id: PlayerId, kind: PitchKind): ForcedThrowName | undefined =>
  THROWS[armFormOf(id)][kind];

export interface Faced {
  throws: Hand;
  heightCm?: number;
  /** Radians the pitcher faces farther toward first base than home. */
  facing: number;
  /** Radians he bends farther forward over his front foot, to throw lower. */
  bow?: number;
  /** How many times as fast as the throw was worked out: an average pitcher's arm is 1. */
  pace?: number;
}

/** Metres from the rubber to the front foot of somebody 183 cm tall, which he bends over. */
const FRONT_FOOT = 1.4;

/**
 * The same throw by somebody who faces another way: gravity and the ground don't care which way that
 * is, so the whole of it turns along. Someone taller lets go higher and farther ahead, just as fast.
 *
 * Someone stronger does the same movement in less time: with the square of `pace` in strength every
 * force grows alike, and only weight counts for less. A bow of a degree or two hardly changes the way
 * weight pulls. Both were checked against the forces themselves: from 0.9 to 1.1 times the pace the
 * ball leaves within 2% of what this says, and bent by up to 0.03 within 1%.
 */
export const leavesHand = (
  name: ForcedThrowName,
  { throws, heightCm = 183, facing, bow = 0, pace = 1 }: Faced,
): { at: Vector; velocity: Vector; spin: Vector } => {
  const { at, velocity, spin } = FORCED_THROWS[name];
  const size = heightCm / 183;
  const mirror = throws === "R" ? 1 : -1;
  const [s, c] = [sin(facing), cos(facing)];
  const [down, along] = [sin(bow), cos(bow)];
  const turned = (x: number, up: number, ahead: number, foot = 0): Vector => {
    const y = up * along - (ahead - foot) * down;
    const z = foot + (ahead - foot) * along + up * down;
    return { x: x * c + z * s, y, z: z * c - x * s };
  };
  const [vx, vy, vz] = velocity.map((n) => n * pace) as [number, number, number];
  const [sx, sy, sz] = spin.map((n) => n * pace) as [number, number, number];
  return {
    at: turned(mirror * at[0] * size, at[1] * size, at[2] * size, FRONT_FOOT * size),
    velocity: turned(mirror * vx, vy, vz),
    // In a mirror things turn the other way about the two axes that lie in it.
    spin: turned(sx, mirror * sy, mirror * sz),
  };
};
