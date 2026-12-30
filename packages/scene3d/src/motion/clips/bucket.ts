import type { Vec3 } from "../../field/geometry";
import { pin } from "../clip";
import type { Keys } from "../tracks";
import { DEG } from "../vec";
import { CARRYING } from "./groundsWork";
import type { ClipBuilder } from "./shared";
import { at, idleWaves, STAND, standArmL, still, stillArm } from "./shared";

/**
 * A bucket of baseballs, metres. Its bail turns on two pins at the rim, and whoever carries it has
 * the top of the bail in the right hand.
 */
export const BUCKET = { radius: 0.148, foot: 0.128, deep: 0.34, bail: 0.17 } as const;
/** Where the hand closes on the bail, from the wrist. */
export const ON_BAIL = { along: 0.085, out: 0.025 } as const;

/** Stands with it and waits. */
export const bucketHold: ClipBuilder = () => ({
  duration: 8,
  loop: true,
  markers: {},
  pelvis: still(STAND.pelvis),
  hips: still(STAND.hips),
  chest: still(STAND.chest),
  look: still(STAND.look),
  footL: still(STAND.footL),
  footR: still(STAND.footR),
  armL: stillArm(standArmL),
  armR: stillArm(CARRYING),
  gripR: [[0, 1]],
  waves: idleWaves(0.8),
});

/** Seconds from which the bucket is on its way back, when a hand can get to the basket again. */
export const POURED = 3.4;
const POUR_ENDS = 4.05;
/** From when until when he has it out over the basket. Any quicker and the balls would fly out. */
const [LIFTED, LOWERS] = [1.35, 3.25] as const;

/** How far it is tipped, in degrees. Twice it goes a little further, for the last ones. */
const TIPPED: readonly (readonly [t: number, degrees: number])[] = [
  [0, 0],
  [1.2, 0],
  [1.7, 52],
  [2.2, 92],
  [2.6, 114],
  [2.75, 106],
  [2.95, 120],
  [3.1, 116],
  [3.6, 0],
  [POUR_ENDS, 0],
];
const smooth = (k: number): number => k * k * (3 - 2 * k);
/** Radians that the bucket is tipped away from whoever pours. */
export const tippedAt = (t: number): number => {
  const next = TIPPED.findIndex(([at]) => at > t);
  if (next <= 0) return 0;
  const [[t0, from], [t1, to]] = [TIPPED[next - 1], TIPPED[next]];
  return (from + (to - from) * smooth((t - t0) / (t1 - t0))) * DEG;
};

/** Metres in front of him and up at which the pins of the bail are while he pours. */
export const POURS_AT = { ahead: 0.58, up: 1.2, aside: -0.13 } as const;
/** Upright it is held higher and nearer, or its bottom would be in the basket. */
const UPRIGHT = { back: 0.1, up: 0.11, until: 50 * DEG } as const;

/** Moments at which the other hand is put to the bottom, wherever that has got to. */
const UNDER = [1.2, 1.45, 1.7, 1.95, 2.2, 2.4, 2.6, 2.75, 2.95, 3.1, 3.25];

const HOLDS = [1.2, 1.45, 1.7, 2.2, 3.1, 3.3, 3.45];

/**
 * Lifts the bucket over something in front of him by its bail, and tips it from below with the
 * other hand until it is empty.
 */
export const bucketPour: ClipBuilder = ({ height = 1 }) => {
  /** The pins of the bail, by the time and in the frame of whoever is as tall as they are. */
  const pins = (t: number): Vec3 => {
    const upright = 1 - Math.min(1, tippedAt(t) / UPRIGHT.until);
    const { ahead, up, aside } = POURS_AT;
    return [aside, (up + UPRIGHT.up * upright) / height, ahead - UPRIGHT.back * upright];
  };
  const holds = ([x, y, z]: Vec3) =>
    pin("r", [x, y + BUCKET.bail + ON_BAIL.out, z - ON_BAIL.along], {
      elbow: [0.75, -0.65, -0.1],
      turn: 110,
    });
  const under = (t: number) => {
    const tip = tippedAt(t);
    const [x, y, z] = pins(t);
    const far = BUCKET.deep + 0.03;
    const point: Vec3 = [
      x + 0.03,
      y - Math.cos(tip) * far - Math.sin(tip) * 0.02,
      z - Math.sin(tip) * far - Math.cos(tip) * 0.08,
    ];
    return pin("l", point, { elbow: [0.7, -0.6, -0.4], turn: -80 + 60 * Math.sin(tip), flex: -25 });
  };
  const bent = { pelvis: [0, 0.94, -0.05], hips: [0, 9, 0], chest: [0, 12, 0] };
  const rows = (row: keyof typeof bent): Keys => [
    at(0, STAND[row]),
    at(LIFTED, bent[row]),
    at(LOWERS, bent[row]),
    at(POUR_ENDS, STAND[row]),
  ];
  return {
    duration: POUR_ENDS,
    loop: false,
    markers: { release: 1, touch: POURED },
    pelvis: rows("pelvis"),
    hips: rows("hips"),
    chest: rows("chest"),
    look: [
      [0, 0, 1.2, 2],
      [0.6, 0, 0.8, 0.8],
      [LOWERS, 0, 0.8, 0.8],
      [POUR_ENDS, 0, 1.4, 4],
    ],
    footL: still(STAND.footL),
    footR: still(STAND.footR),
    armL: [[0, standArmL], ...UNDER.map((t) => [t, under(t)] as const), [3.7, standArmL]],
    armR: [
      [0, CARRYING],
      // Up beside him first, clear of the basket.
      [0.75, holds([-0.3, 1.02 / height, 0.26])],
      ...HOLDS.map((t) => [t, holds(pins(t))] as const),
      [3.7, holds([-0.3, 1.02 / height, 0.26])],
      [POUR_ENDS, CARRYING],
    ],
    gripL: [
      [0, 0.4],
      [0.8, 0.05],
      [LOWERS, 0.05],
      [3.7, 0.4],
    ],
    gripR: [[0, 1]],
  };
};
