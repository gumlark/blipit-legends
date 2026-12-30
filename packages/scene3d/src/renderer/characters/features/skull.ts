import { Vector3 } from "three";

import type { PartGeometry } from "../assets";
import { SKULL } from "../tuck";
import { earZone, LOCKS, smooth, wildHairZone } from "./faceZones";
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
const NECK = [1.6, 1.62] as const;
/** Below this a map holds eyes, mouths and loose locks of hair. */
const HEAD_MAP = 0.44;
/**
 * The back of the neck gets a strip of the map of its own, because every photograph ends somewhere
 * else there and its last row of pixels was stretched all the way down, hair included.
 */
const NAPE = { beside: 0.36, top: 1.59, v: 0.48, perMetre: 0.6 };

/**
 * How far a bare ear stands off the skull at most, by where it is on the map. Long hair makes the
 * top of an ear wider than that, which left a point beside a shaved head.
 */
const earReach = (v: number): number =>
  0.03 - 0.017 * smooth(0.64, 0.67, v) - 0.009 * smooth(0.67, 0.715, v);

const spotOf = (position: Float32Array, i: number): string =>
  [0, 1, 2].map((k) => Math.round(position[i * 3 + k] * 5000)).join();

/**
 * Lets skin that was pressed down face the way it lies now, by `share`. Folded locks face every
 * way, so what faces the inside of the head is turned around.
 */
const faceAlong = (
  position: Float32Array,
  index: ArrayLike<number>,
  share: Float32Array,
  normal: Float32Array,
): void => {
  const sums = new Map<string, Vector3>();
  const [a, b, c, middle] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(...SKULL)];
  for (let t = 0; t < index.length; t += 3) {
    const corners = [index[t], index[t + 1], index[t + 2]];
    if (!corners.some((i) => share[i] > 0)) continue;
    [a, b, c].forEach((point, k) => point.fromArray(position, corners[k] * 3));
    const out = b.clone().sub(a).cross(c.clone().sub(a));
    // Away from the middle of the skull, or below it from the middle of the neck.
    if (out.dot(a.sub(middle.setY(Math.min(SKULL[1], a.y)))) < 0) out.negate();
    for (const i of corners) {
      const spot = spotOf(position, i);
      const sum = sums.get(spot);
      if (sum) sum.add(out);
      else sums.set(spot, out.clone());
    }
  }
  for (const [i, part] of share.entries()) {
    const sum = part > 0 && sums.get(spotOf(position, i));
    if (!sum) continue;
    a.fromArray(normal, i * 3)
      .lerp(sum.normalize(), part)
      .normalize()
      .toArray(normal, i * 3);
  }
};

/** A head whose neck shows painted skin at the back instead of the end of the photograph. */
export const withCleanNape = (head: PartGeometry): PartGeometry => {
  const uv = head.uv.slice();
  for (let i = 0; i < head.count; i++) {
    const [away, v] = [Math.abs(uv[i * 2] - 0.5), uv[i * 2 + 1]];
    const down = NAPE.top - head.position[i * 3 + 1];
    if (away > NAPE.beside && v > LOCKS.below && down > 0)
      uv[i * 2 + 1] = NAPE.v - down * NAPE.perMetre;
  }
  return { ...head, uv };
};

/**
 * A head without the hair that is modelled on it, for somebody who wears it another way. Hair is
 * pressed down to the skull, and loose locks disappear inside.
 */
export const withoutHair = (head: PartGeometry): PartGeometry => {
  const position = head.position.slice();
  const normal = head.normal.slice();
  const lock = new Uint8Array(head.count);
  const pressed = new Float32Array(head.count);
  for (let i = 0; i < head.count; i++) {
    const [u, v] = [head.uv[i * 2], head.uv[i * 2 + 1]];
    if (u > LOCKS.beside && v < LOCKS.below && position[i * 3 + 1] > NECK[0]) lock[i] = 1;
    const away = Math.abs(u - 0.5);
    if (v < HEAD_MAP) continue;
    const ear = earZone(away, v);
    const share =
      ear > 0.4 ? 0 : wildHairZone(away, v) * smooth(NECK[0], NECK[1], position[i * 3 + 1]);
    if (share <= 0 && ear <= 0) continue;
    const [x, y, z] = SKULL.map((middle, k) => position[i * 3 + k] - middle);
    const r = Math.hypot(x, y, z);
    const flat = Math.hypot(x, z);
    const bare = skullRadius(Math.atan2(x, z) * DEGREES, Math.atan2(y, flat) * DEGREES) + 0.0015;
    if (r <= bare) continue;
    const wanted = r + (bare - r) * share;
    const most = ear > 0 ? Math.min(wanted, bare + earReach(v)) : wanted;
    if (most >= r) continue;
    const k = most / r;
    position[i * 3] = SKULL[0] + x * k;
    position[i * 3 + 1] = SKULL[1] + y * k;
    position[i * 3 + 2] = SKULL[2] + z * k;
    pressed[i] = share;
  }
  const index = head.index.filter((_, i, all) => !lock[all[i - (i % 3)]]);
  faceAlong(position, index, pressed, normal);
  return withCleanNape({ ...head, position, normal, index });
};
