import type { ArmForm, ForcedThrowName, Hand, PitchKind, PlayerId, Triple } from "../contract";
import { clamp, cos, sin } from "../math";
import type { Vector } from "./batPhysics";
import { OTHER_GRIPS } from "./otherGrips";
import { armSlot, gripOf } from "./pitchStyle";

/**
 * A pitch that muscles and fingers threw, worked out offline: how the ball leaves the hand. Metres
 * from the middle of the rubber on the mound, for somebody 183 cm tall; metres and radians a second.
 */
export interface Release {
  at: Triple;
  velocity: Triple;
  spin: Triple;
}

interface Leaves extends Release {
  kind: PitchKind;
}

/** By name, as recorded in `packages/scene3d/src/motion/throws`, where the body that threw them is. */
export const FORCED_THROWS: Record<ForcedThrowName, Leaves> = {
  "forces-overhand-fastball": {
    kind: "fastball",
    at: [-0.5581, 1.6953, 1.6545],
    velocity: [5.1193, -2.3897, 41.9534],
    spin: [-196.3078, 47.71, 134.3476],
  },
  "forces-overhand-sinker": {
    kind: "sinker",
    at: [-0.6756, 1.5898, 1.6449],
    velocity: [6.0993, -1.9953, 41.4361],
    spin: [-178.5131, -78.8734, 137.4156],
  },
  "forces-overhand-cutter": {
    kind: "cutter",
    at: [-0.2918, 1.8102, 1.7012],
    velocity: [5.3258, -1.6435, 39.7993],
    spin: [-42.8343, 99.041, 229.8722],
  },
  "forces-overhand-slider": {
    kind: "slider",
    at: [-0.6245, 1.6428, 1.6687],
    velocity: [6.2564, -0.0542, 37.7522],
    spin: [71.0779, 78.1322, 207.3152],
  },
  "forces-overhand-curveball": {
    kind: "curveball",
    at: [-0.0292, 1.7662, 1.6913],
    velocity: [0.6447, 0.7953, 35.5717],
    spin: [182.2247, 20.2646, 155.3803],
  },
  "forces-overhand-changeup": {
    kind: "changeup",
    at: [-0.6432, 1.6396, 1.6884],
    velocity: [4.3202, -1.5139, 38.0345],
    spin: [-152.2793, -78.081, 91.0602],
  },
  "forces-overhand-splitter": {
    kind: "splitter",
    at: [-0.5291, 1.6693, 1.7072],
    velocity: [6.973, -1.2252, 38.0138],
    spin: [-67.8173, -70.9894, 108.1542],
  },
  "forces-three-quarter-fastball": {
    kind: "fastball",
    at: [-0.7054, 1.5273, 1.7423],
    velocity: [5.6539, -1.8874, 41.9113],
    spin: [-185.784, -101.5767, 118.6444],
  },
  "forces-three-quarter-sinker": {
    kind: "sinker",
    at: [-0.7207, 1.468, 1.7054],
    velocity: [7.2237, -1.0848, 41.2896],
    spin: [-90.1173, -185.9876, 96.6035],
  },
  "forces-three-quarter-cutter": {
    kind: "cutter",
    at: [-0.6031, 1.6209, 1.7366],
    velocity: [5.9237, -1.5456, 39.718],
    spin: [-83.9953, 30.048, 232.295],
  },
  "forces-three-quarter-slider": {
    kind: "slider",
    at: [-0.7311, 1.5003, 1.7099],
    velocity: [7.2045, -0.4238, 37.5795],
    spin: [-0.6033, 72.279, 218.5868],
  },
  "forces-three-quarter-curveball": {
    kind: "curveball",
    at: [-0.5744, 1.6601, 1.6966],
    velocity: [1.4266, 0.6484, 35.5505],
    spin: [124.5805, 115.5256, 166.2291],
  },
  "forces-three-quarter-changeup": {
    kind: "changeup",
    at: [-0.8175, 1.4281, 1.7471],
    velocity: [5.4126, -0.3882, 37.9245],
    spin: [-54.6615, -154.843, 86.3652],
  },
  "forces-three-quarter-splitter": {
    kind: "splitter",
    at: [-0.7655, 1.5204, 1.6922],
    velocity: [4.5287, -0.4062, 38.3998],
    spin: [-15.7368, -108.2589, 93.9326],
  },
  "forces-sidearm-fastball": {
    kind: "fastball",
    at: [-0.914, 1.1376, 1.7175],
    velocity: [5.9969, -0.2308, 40.6661],
    spin: [-96.3889, -181.8572, 129.7124],
  },
  "forces-sidearm-sinker": {
    kind: "sinker",
    at: [-0.9368, 0.9712, 1.7039],
    velocity: [5.0159, 1.0652, 40.3935],
    spin: [31.1124, -191.7879, 108.6599],
  },
  "forces-sidearm-cutter": {
    kind: "cutter",
    at: [-0.9588, 1.2108, 1.6165],
    velocity: [3.5907, -0.4116, 38.8547],
    spin: [-97.5786, -49.9379, 217.1811],
  },
  "forces-sidearm-slider": {
    kind: "slider",
    at: [-0.9277, 1.122, 1.7191],
    velocity: [6.1038, 0.3466, 36.6516],
    spin: [-27.6023, 56.7652, 227.4087],
  },
  "forces-sidearm-curveball": {
    kind: "curveball",
    at: [-0.8032, 1.4306, 1.6775],
    velocity: [3.2769, 0.7556, 34.3892],
    spin: [54.322, 157.7312, 192.4251],
  },
  "forces-sidearm-changeup": {
    kind: "changeup",
    at: [-1.003, 0.9191, 1.623],
    velocity: [3.7812, 1.6143, 36.9741],
    spin: [40.5306, -153.6099, 66.1296],
  },
  "forces-sidearm-splitter": {
    kind: "splitter",
    at: [-0.9199, 1.0901, 1.7166],
    velocity: [6.166, 1.2752, 37.0173],
    spin: [50.8069, -96.9214, 79.8086],
  },
  "forces-submarine-fastball": {
    kind: "fastball",
    at: [-0.9817, 0.8208, 1.6662],
    velocity: [5.8639, 1.4932, 38.8616],
    spin: [22.7899, -202.7554, 99.2191],
  },
  "forces-submarine-sinker": {
    kind: "sinker",
    at: [-0.884, 0.7055, 1.7476],
    velocity: [6.6719, 2.4624, 38.3037],
    spin: [126.1038, -153.548, 81.9597],
  },
  "forces-submarine-cutter": {
    kind: "cutter",
    at: [-0.9697, 0.9016, 1.6786],
    velocity: [5.3232, 0.8215, 36.9453],
    spin: [-39.7484, -75.6847, 207.7807],
  },
  "forces-submarine-slider": {
    kind: "slider",
    at: [-0.9346, 0.7625, 1.6325],
    velocity: [4.7373, 1.155, 35.2146],
    spin: [-48.3888, 8.8693, 222.6605],
  },
  "forces-submarine-curveball": {
    kind: "curveball",
    at: [-0.9117, 1.0171, 1.6953],
    velocity: [2.7267, 1.202, 32.9247],
    spin: [-39.32, 171.9564, 199.6432],
  },
  "forces-submarine-changeup": {
    kind: "changeup",
    at: [-0.8727, 0.537, 1.7109],
    velocity: [4.8094, 3.0067, 35.1397],
    spin: [102.8375, -104.2033, 92.8265],
  },
  "forces-submarine-splitter": {
    kind: "splitter",
    at: [-0.9421, 0.7978, 1.713],
    velocity: [4.4742, 2.4002, 35.5645],
    spin: [85.1201, -48.8519, 82.5436],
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

export interface Gripper {
  id: PlayerId;
  /** His rating for movement, from -20 to 20. */
  movement: number;
}

/** How much it turns across its flight, which makes a pitch move. The rest spins like a bullet. */
const moves = ({ spin: [x, y] }: Release): number => x * x + y * y;

/**
 * How this pitcher's own fingers let the pitch go. No two hold a ball alike: whoever has more movement
 * has a grip that turns it more across its flight, and an average one that of the learned throw.
 */
const ownRelease = (name: ForcedThrowName, by?: Gripper): Release => {
  const learned = FORCED_THROWS[name];
  if (!by) return learned;
  const all = [learned, ...OTHER_GRIPS[name]].sort((a, b) => moves(a) - moves(b));
  const middle = all.indexOf(learned);
  const better = clamp(gripOf(by.id, learned.kind) + by.movement / 20, -1, 1);
  const steps = Math.round(better * (better > 0 ? all.length - 1 - middle : middle));
  return all[middle + steps] ?? learned;
};

export interface Faced {
  throws: Hand;
  /** Whose fingers let it go; without him, those that the throw was learned with. */
  gripper?: Gripper;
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
  { throws, gripper, heightCm = 183, facing, bow = 0, pace = 1 }: Faced,
): { at: Vector; velocity: Vector; spin: Vector } => {
  const { at, velocity, spin } = ownRelease(name, gripper);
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
