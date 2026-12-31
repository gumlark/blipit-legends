import { LARGER, settleHead } from "../head";
import { SKULL } from "../tuck";
import { smooth } from "./faceZones";
import { skullRadius } from "./skull";

export type Vector = [x: number, y: number, z: number];

const DEGREES = 180 / Math.PI;
/** The middle of the skull, on a head that has settled on its neck. */
export const MIDDLE = settleHead(new Float32Array(SKULL));

/** Both sides of a head are alike: 0 is ahead, 180 behind. */
export const aside = (around: number): number =>
  Math.abs(((((around + 180) % 360) + 360) % 360) - 180);

/** How far bare skin is from the line through the middle of the head, at a height. */
const headAt = (around: number, y: number): number => {
  const up = y - MIDDLE[1];
  const side = aside(around);
  let flat = 0.08;
  for (let step = 0; step < 6; step++) {
    const r = skullRadius(side, Math.atan2(up, flat) * DEGREES) * (1 + LARGER);
    flat = Math.sqrt(Math.max(0.03 ** 2, r * r - up * up));
  }
  return flat;
};
export const outward = (around: number, y: number, flat: number): Vector => [
  Math.sin(around / DEGREES) * flat,
  y,
  MIDDLE[2] + Math.cos(around / DEGREES) * flat,
];
/** A place that far off the skin of the head, or inside it. */
export const wornAt = (around: number, y: number, out: number): Vector =>
  outward(around, y, headAt(around, y) + out);

/** A place that far off the scalp, in a direction from the middle of the skull: 90 is the crown. */
export const onScalp = (around: number, up: number, out: number): Vector => {
  const r = skullRadius(aside(around), up) * (1 + LARGER) + out;
  const [x, , z] = outward(around, 0, r * Math.cos(up / DEGREES));
  return [x, MIDDLE[1] + r * Math.sin(up / DEGREES), z];
};
/** The direction in which a height is on somebody's scalp, for `onScalp`. */
export const upAt = (around: number, y: number): number =>
  Math.atan2(y - MIDDLE[1], headAt(around, y)) * DEGREES;

/** Where hair stops clinging to the head and hangs down. */
const NAPE = 1.64;
export const FALLS = 1.68;

/** How far hair that hangs over nothing but the neck is from the middle line at a height. */
const plainFallAt = (around: number, y: number): number => {
  // The skull curves in at the bottom, but hair falls straight from its widest place.
  const flat = headAt(around, Math.max(y, FALLS));
  return y >= NAPE ? flat : flat - 0.2 * (NAPE - y);
};
/** The same from a table, since hair asks for it thousands of times. */
const TABLE = { low: 1.3, step: 0.01, rows: 61, turn: 7.5, columns: 25 };
let table: Float32Array | null = null;
export const headFallAt = (around: number, y: number): number => {
  const { low, step, rows, turn, columns } = TABLE;
  table ??= Float32Array.from({ length: rows * columns }, (_, i) =>
    plainFallAt((i % columns) * turn, low + Math.floor(i / columns) * step),
  );
  const [across, up] = [aside(around) / turn, Math.max(0, (y - low) / step)];
  const [column, row] = [Math.min(columns - 2, Math.floor(across)), Math.min(rows - 2, Math.floor(up))]; // prettier-ignore
  const at = row * columns + column;
  const [s, t] = [across - column, Math.min(1, up - row)];
  const above = table[at + columns] * (1 - s) + table[at + columns + 1] * s;
  return (table[at] * (1 - s) + table[at + 1] * s) * (1 - t) + above * t;
};

/** Hair sinks into other hair a little before the skin stops it. */
const GIVE = 0.004;
/** The neck ends here, and the shirt is what stops hair. */
const NECK = 1.56;
/**
 * Moves a place that got inside the head or neck of the bind pose back out. Hair that hangs still
 * is left where it is.
 */
export const keepOut = (at: Vector): boolean => {
  const [x, y, z] = [at[0], at[1], at[2] - MIDDLE[2]];
  const flat = Math.hypot(x, z);
  if (y > 1.9 || y < NECK) return false;
  // A hat is thicker than the hair under it.
  const hat = 0.014 * smooth(1.72, 1.74, y);
  const wide = headFallAt(Math.atan2(x, z) * DEGREES, y) + hat - GIVE;
  if (flat >= wide) return false;
  const [side, ahead] = flat > 1e-6 ? [x / flat, z / flat] : [0, -1];
  at[0] = side * wide;
  at[2] = MIDDLE[2] + ahead * wide;
  return true;
};

/** Share of how far out hair falls that the neck under it takes up at its lower end. */
const SLIM = 0.6;
/**
 * What hair can't get into, as the corners of two bodies: head and neck, and the hat. Between the
 * neck and hair that hangs there is room, for when somebody looks up with his back bent.
 */
export const headCorners = (): Float32Array[] => {
  const ring = (y: number, share = 1, out = 0): Vector[] =>
    Array.from({ length: 20 }, (_, i) =>
      outward(i * 18, y, headFallAt(i * 18, y) * share + out - GIVE),
    );
  return [
    [ring(NECK, SLIM), ring(FALLS - 0.01), ring(1.72)],
    [1.74, 1.78, 1.82, 1.86].map((y) => ring(y, 1, 0.014)),
  ].map((rings) => Float32Array.from(rings.flat(2)));
};
