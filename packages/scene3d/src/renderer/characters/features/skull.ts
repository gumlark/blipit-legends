import type { PartGeometry } from "../assets";
import { SKULL } from "../tuck";
import { earZone, smooth, wildHairZone } from "./faceZones";
import table from "./skull.json";

const DEGREES = 180 / Math.PI;
const between = (row: readonly number[], at: number): number => {
  const i = Math.min(row.length - 2, Math.floor(at));
  return row[i] + (row[i + 1] - row[i]) * (at - i);
};

/**
 * Metres from the middle of the skull to bare skin, by direction. `around` is 0 ahead and 180
 * behind, `up` from -80 to 90. Measured on the shaved head, without its ears.
 */
export const skullRadius = (around: number, up: number): number => {
  const row = (Math.min(90, Math.max(-80, up)) + 80) / (170 / (table.length - 1));
  const column = Math.min(180, Math.abs(around)) / (180 / (table[0].length - 1));
  const i = Math.min(table.length - 2, Math.floor(row));
  const [a, b] = [between(table[i], column), between(table[i + 1], column)];
  return (a + (b - a) * (row - i)) / 1000;
};

/** Under the lowest of these there is a neck, which every head keeps. */
const NECK = [1.6, 1.64] as const;
/** Below this a map holds eyes, mouths and loose locks of hair. */
const HEAD_MAP = 0.44;
const LOCKS = { beside: 0.36, below: 0.33 };

/**
 * A head without the hair that is modelled on it, for somebody who wears it another way. Hair is
 * pressed down to the skull, and loose locks disappear inside.
 */
export const withoutHair = (head: PartGeometry): PartGeometry => {
  const position = head.position.slice();
  const normal = head.normal.slice();
  const lock = new Uint8Array(head.count);
  for (let i = 0; i < head.count; i++) {
    const [u, v] = [head.uv[i * 2], head.uv[i * 2 + 1]];
    if (u > LOCKS.beside && v < LOCKS.below && position[i * 3 + 1] > NECK[0]) lock[i] = 1;
    const away = Math.abs(u - 0.5);
    if (v < HEAD_MAP || earZone(away, v) > 0.4) continue;
    const share = wildHairZone(away, v) * smooth(NECK[0], NECK[1], position[i * 3 + 1]);
    if (share <= 0) continue;
    const [x, y, z] = SKULL.map((middle, k) => position[i * 3 + k] - middle);
    const r = Math.hypot(x, y, z);
    const flat = Math.hypot(x, z);
    const bare = skullRadius(Math.atan2(x, z) * DEGREES, Math.atan2(y, flat) * DEGREES) + 0.0015;
    if (r <= bare) continue;
    const k = 1 + (bare / r - 1) * share;
    position[i * 3] = SKULL[0] + x * k;
    position[i * 3 + 1] = SKULL[1] + y * k;
    position[i * 3 + 2] = SKULL[2] + z * k;
    // Folded locks face every way; the skull is round.
    const out = [x / r, y / r, z / r];
    const n = out.map((d, axis) => normal[i * 3 + axis] * (1 - share) + d * share);
    const length = Math.hypot(...n) || 1;
    for (let axis = 0; axis < 3; axis++) normal[i * 3 + axis] = n[axis] / length;
  }
  const index = head.index.filter((_, i, all) => !lock[all[i - (i % 3)]]);
  return { ...head, position, normal, index };
};
