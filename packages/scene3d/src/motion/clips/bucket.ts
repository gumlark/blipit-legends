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
export const BUCKET = { radius: 0.148, deep: 0.34, bail: 0.17 } as const;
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
export const POURED = 3.6;
const POUR_ENDS = 4.35;
/** From when until when he has it out over the basket. Any quicker and the balls would hop out. */
const [LIFTED, LOWERS] = [1.4, 3.4] as const;

/** How far it is tipped, in degrees. Twice it goes a little further, for the last ones. */
const TIPPED: readonly (readonly [t: number, degrees: number])[] = [
  [0, 0],
  [LIFTED, 0],
  [1.9, 52],
  [2.4, 92],
  [2.8, 114],
  [2.95, 106],
  [3.15, 120],
  [3.3, 116],
  [3.8, 0],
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
export const POURS_AT = { ahead: 0.6, up: 1.2, aside: -0.08 } as const;
/** Upright it is held higher and nearer, or its bottom would be in the basket. */
const UPRIGHT = { back: 0.1, up: 0.11, until: 50 * DEG } as const;

/** Where the pins are while he only stands there with it, by his side. */
const HANGS: Vec3 = [-0.386, 0.69, 0.07];
/** Seconds after which it goes forward too. Until then it only goes up, clear of the basket. */
const FORWARD = 0.35;
/** From 0 to 1 without a jerk at either end, or the balls on top would fly on without the bucket. */
const gently = (k: number): number => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * x * (10 + x * (6 * x - 15));
};

/** From here on, in radians, the hand below holds it by the side. */
const UNDERNEATH = 80 * DEG;
/** It is poured a little to his left, so many metres on each metre ahead. */
const ASLANT = 0.17;
/** From the middle of the palm to its wrist. */
const PALM: Vec3 = [0.05, 0.01, -0.05];

const every = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
/** Past that the balls drop straight from the rim, so he reaches further with every bit he tips it. */
const UPSIDE_DOWN = { ahead: 0.12, from: 60 * DEG } as const;
/** Moments at which the hand on the bail is put where the bucket has to be, and the one below it. */
const HOLDS = every(0.1, 3.6, 0.1);
const UNDER = every(0.8, LOWERS, 0.1);

/**
 * Lifts the bucket over something in front of him by its bail, and tips it from below with the
 * other hand until it is empty.
 */
export const bucketPour: ClipBuilder = ({ height = 1 }) => {
  /** The pins of the bail, by the time and in the frame of whoever is as tall as they are. */
  const pins = (t: number): Vec3 => {
    const upright = 1 - Math.min(1, tippedAt(t) / UPRIGHT.until);
    const { ahead, up, aside } = POURS_AT;
    const down = Math.max(0, tippedAt(t) / UPSIDE_DOWN.from - 1);
    const over = [
      aside,
      (up + UPRIGHT.up * upright) / height,
      ahead - UPRIGHT.back * upright + UPSIDE_DOWN.ahead * down,
    ];
    const raised = gently(t / LIFTED);
    const forward = gently((t - FORWARD) / (LIFTED - FORWARD));
    const [x, y, z] = HANGS.map((v, i) => v + (over[i]! - v) * (i === 1 ? raised : forward));
    return [x!, y!, z!];
  };
  /** The hand turns on the way up, from how it carries to how it pours. */
  const holds = (t: number, [x, y, z]: Vec3 = pins(t)) => {
    const { turn, elbow } = CARRYING;
    const k = gently(t / LIFTED);
    const out = [-elbow[0], elbow[1], elbow[2]];
    return pin("r", [x, y + BUCKET.bail + ON_BAIL.out, z - ON_BAIL.along], {
      elbow: [0.75, -0.65, -0.1].map((v, i) => out[i]! + (v - out[i]!) * k) as unknown as Vec3,
      turn: turn + (110 - turn) * k,
    });
  };
  /**
   * The other palm is up all the time. It holds the bottom, and as that goes up, the side that comes
   * to be below.
   */
  const under = (t: number) => {
    const tip = tippedAt(t);
    const [x, y, z] = pins(t);
    const k = smooth(Math.min(1, tip / UNDERNEATH));
    const round = Math.sin(Math.PI * k) * 0.03;
    const down = BUCKET.deep + 0.02 - 0.09 * k + round;
    const front = 0.08 + (BUCKET.radius - 0.06) * k + round;
    const [cos, sin] = [Math.cos(tip), Math.sin(tip)];
    const ahead = front * cos - down * sin;
    const point: Vec3 = [
      x + ahead * ASLANT + PALM[0],
      y + (-front * sin - down * cos + PALM[1] + 0.05 * sin) / height,
      z + ahead + PALM[2] - 0.06 * sin,
    ];
    return pin("l", point, { elbow: [0.7, -0.6, -0.4], turn: -80, flex: 0 });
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
    armL: [[0, standArmL], ...UNDER.map((t) => [t, under(t)] as const), [3.9, standArmL]],
    armR: [
      [0, CARRYING],
      ...HOLDS.map((t) => [t, holds(t)] as const),
      [4, holds(4, [-0.3, 1.02 / height, 0.26])],
      [POUR_ENDS, CARRYING],
    ],
    gripL: [
      [0, 0.4],
      [0.7, 0.05],
      [LOWERS, 0.05],
      [3.9, 0.4],
    ],
    gripR: [[0, 1]],
  };
};
