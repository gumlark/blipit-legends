import type { ArmForm, ForcedThrowName, Hand, PitchKind, PlayerId, Triple } from "../contract";
import { cos, sin } from "../math";
import type { Vector } from "./batPhysics";
import { armSlot } from "./pitchStyle";

/**
 * A pitch that muscles and fingers threw, worked out offline: how the ball leaves the hand. Metres
 * from the middle of the rubber on the mound, for somebody 183 cm tall; metres and radians a second.
 */
interface Leaves {
  kind: PitchKind;
  at: Triple;
  velocity: Triple;
  spin: Triple;
}

/** By name, as recorded in `packages/scene3d/src/motion/throws`, where the body that threw them is. */
export const FORCED_THROWS: Record<ForcedThrowName, Leaves> = {
  "forces-overhand-fastball": {
    kind: "fastball",
    at: [-0.3502, 1.7428, 1.7535],
    velocity: [4.0933, -2.5414, 42.0568],
    spin: [-202.1296, 16.4781, 14.1921],
  },
  "forces-overhand-sinker": {
    kind: "sinker",
    at: [-0.6436, 1.6082, 1.739],
    velocity: [6.084, -1.8358, 41.4461],
    spin: [-138.1729, -101.8277, 90.0623],
  },
  "forces-overhand-cutter": {
    kind: "cutter",
    at: [-0.5644, 1.6807, 1.6816],
    velocity: [7.5351, -1.608, 39.4418],
    spin: [-65.9849, 34.1003, 238.2382],
  },
  "forces-overhand-slider": {
    kind: "slider",
    at: [-0.4752, 1.6821, 1.7663],
    velocity: [10.9404, -1.2489, 36.6481],
    spin: [-65.4614, 56.9303, 184.985],
  },
  "forces-overhand-curveball": {
    kind: "curveball",
    at: [-0.1479, 1.7282, 1.7181],
    velocity: [3.3493, 0.7004, 35.4205],
    spin: [151.4018, 30.4989, 237.4412],
  },
  "forces-overhand-changeup": {
    kind: "changeup",
    at: [-0.5177, 1.6879, 1.7544],
    velocity: [4.4193, -1.5211, 38.0234],
    spin: [-125.4763, -92.3183, 108.8131],
  },
  "forces-overhand-splitter": {
    kind: "splitter",
    at: [-0.4147, 1.6645, 1.7602],
    velocity: [6.1588, -1.1759, 38.1552],
    spin: [-60.024, -59.4702, 99.1796],
  },
  "forces-three-quarter-fastball": {
    kind: "fastball",
    at: [-0.6817, 1.5019, 1.7871],
    velocity: [5.0611, -1.7225, 41.9937],
    spin: [-171.2278, -106.8618, 23.8131],
  },
  "forces-three-quarter-sinker": {
    kind: "sinker",
    at: [-0.7815, 1.3968, 1.8011],
    velocity: [7.5588, -0.9285, 41.2344],
    spin: [-85.8228, -152.0962, 73.7769],
  },
  "forces-three-quarter-cutter": {
    kind: "cutter",
    at: [-0.7291, 1.4664, 1.7876],
    velocity: [9.3142, -1.1917, 39.0762],
    spin: [-83.6047, -13.8473, 202.5432],
  },
  "forces-three-quarter-slider": {
    kind: "slider",
    at: [-0.7514, 1.4568, 1.7899],
    velocity: [6.9747, -0.5952, 37.6214],
    spin: [-25.4164, 36.3122, 240.3527],
  },
  "forces-three-quarter-curveball": {
    kind: "curveball",
    at: [-0.5048, 1.5511, 1.7777],
    velocity: [2.3998, 0.8583, 35.4942],
    spin: [126.5092, 99.7962, 206.2288],
  },
  "forces-three-quarter-changeup": {
    kind: "changeup",
    at: [-0.7383, 1.4864, 1.7931],
    velocity: [7.7134, -0.4955, 37.523],
    spin: [-42.065, -121.6866, 97.6482],
  },
  "forces-three-quarter-splitter": {
    kind: "splitter",
    at: [-0.7146, 1.4881, 1.7606],
    velocity: [5.821, -0.3324, 38.2258],
    spin: [-10.3909, -83.5157, 94.5794],
  },
  "forces-sidearm-fastball": {
    kind: "fastball",
    at: [-0.9616, 1.1534, 1.7172],
    velocity: [5.3501, -0.0517, 40.7572],
    spin: [-77.1969, -184.8541, -8.6316],
  },
  "forces-sidearm-sinker": {
    kind: "sinker",
    at: [-0.9349, 0.9976, 1.7619],
    velocity: [5.6129, 0.8209, 40.3198],
    spin: [5.5266, -170.523, 101.9572],
  },
  "forces-sidearm-cutter": {
    kind: "cutter",
    at: [-0.9102, 1.1847, 1.762],
    velocity: [4.7392, -0.4245, 38.7325],
    spin: [-101.2189, -25.0889, 202.4935],
  },
  "forces-sidearm-slider": {
    kind: "slider",
    at: [-0.8895, 1.2121, 1.7288],
    velocity: [7.0388, -0.0527, 36.483],
    spin: [-49.1794, -0.8334, 208.3271],
  },
  "forces-sidearm-curveball": {
    kind: "curveball",
    at: [-0.812, 1.0636, 1.7647],
    velocity: [3.5558, 1.1686, 34.3508],
    spin: [5.8968, 141.7851, 200.4188],
  },
  "forces-sidearm-changeup": {
    kind: "changeup",
    at: [-0.9546, 1.1201, 1.7251],
    velocity: [4.7075, 1.1108, 36.8855],
    spin: [38.7389, -128.2299, 99.1246],
  },
  "forces-sidearm-splitter": {
    kind: "splitter",
    at: [-0.8787, 1.1611, 1.7716],
    velocity: [4.995, 0.8866, 37.2044],
    spin: [26.9881, -83.6259, 103.2938],
  },
  "forces-submarine-fastball": {
    kind: "fastball",
    at: [-0.891, 0.6687, 1.747],
    velocity: [4.7425, 1.9845, 38.9937],
    spin: [32.4798, -193.3463, -13.1341],
  },
  "forces-submarine-sinker": {
    kind: "sinker",
    at: [-0.8191, 0.6248, 1.7977],
    velocity: [11.7306, 2.2196, 37.0838],
    spin: [65.8983, -127.5272, 120.2086],
  },
  "forces-submarine-cutter": {
    kind: "cutter",
    at: [-0.8821, 0.7467, 1.7259],
    velocity: [10.0146, 0.8754, 35.9562],
    spin: [-70.7151, -38.092, 184.0382],
  },
  "forces-submarine-slider": {
    kind: "slider",
    at: [-0.8899, 0.8109, 1.7739],
    velocity: [8.9255, 0.9479, 34.3996],
    spin: [-59.5455, 16.9149, 180.6386],
  },
  "forces-submarine-curveball": {
    kind: "curveball",
    at: [-0.7353, 0.5809, 1.7292],
    velocity: [5.1507, 1.9504, 32.5973],
    spin: [-43.8639, 112.4537, 158.206],
  },
  "forces-submarine-changeup": {
    kind: "changeup",
    at: [-0.9499, 0.734, 1.7098],
    velocity: [4.2391, 2.4717, 35.2532],
    spin: [79.4868, -88.739, 76.1536],
  },
  "forces-submarine-splitter": {
    kind: "splitter",
    at: [-0.935, 0.8275, 1.7245],
    velocity: [3.5635, 2.0297, 35.6908],
    spin: [45.6523, -53.3426, 87.6785],
  },
};

/** From who he is, by the height that he lets every pitch go from: about 3 in 100 are submariners. */
export const armFormOf = (id: PlayerId): ArmForm => {
  const slot = armSlot(id);
  if (slot > 0.5) return "overhand";
  if (slot > -0.65) return "three-quarter";
  return slot > -0.99 ? "sidearm" : "submarine";
};

/** The throw by muscles and fingers that this pitcher has for a pitch. */
export const forcedThrowOf = (id: PlayerId, kind: PitchKind): ForcedThrowName =>
  `forces-${armFormOf(id)}-${kind}`;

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
