import { type HairStyle, type PlayerFeatures, USUAL_HAIR_LENGTH } from "@blipit/league";
import { BufferAttribute, BufferGeometry, Color } from "three";

import type { Level } from "../assets";
import { ABOVE_NECK, LARGER, settleHead, unsettleHead } from "../head";
import { RIG_BONES } from "../rig";
import { type HatLining, SKULL, tuckUnder } from "../tuck";
import { BEARD_DEPTH, BEARDS, hairZone, smooth } from "./faceZones";
import type { HairLay } from "./hairMaterial";
import { skullRadius } from "./skull";

type Vector = [x: number, y: number, z: number];

export interface HairJob {
  /** The skin as it is worn: resized, tucked under the hat and settled on the neck. */
  skin: BufferGeometry;
  features: PlayerFeatures;
  /** Colors for whatever has none of its own. */
  hairColor: number;
  level: Level;
  hat: { lining: HatLining; gap: number; helmet: boolean } | null;
}

const HEAD = RIG_BONES.indexOf("head");
const NECK = RIG_BONES.indexOf("neck_01");
const CHEST = RIG_BONES.indexOf("spine_03");
const LAYERS: Record<Level, number> = { near: 9, mid: 4, far: 1 };

/** Collects corners and triangles of all the hair somebody has. */
class Hairdresser {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly color: number[] = [];
  readonly bones: number[] = [];
  readonly weights: number[] = [];
  /** The corner of the skin that each one follows when the face moves, or -1. */
  readonly follows: number[] = [];
  readonly index: number[] = [];

  add(
    at: Vector,
    normal: Vector,
    uv: readonly [number, number],
    color: Color,
    light: number,
    height: number,
    bones: ArrayLike<number>,
    weights: ArrayLike<number>,
    follows = -1,
  ): number {
    this.position.push(...at);
    this.normal.push(...normal);
    this.uv.push(...uv);
    this.color.push(color.r * light, color.g * light, color.b * light, height);
    for (let k = 0; k < 4; k++) {
      this.bones.push(bones[k] ?? 0);
      this.weights.push(weights[k] ?? 0);
    }
    this.follows.push(follows);
    return this.follows.length - 1;
  }

  finish(skin: BufferGeometry): BufferGeometry {
    const geometry = new BufferGeometry();
    const set = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), size));
    set("position", this.position, 3);
    set("normal", this.normal, 3);
    set("uv", this.uv, 2);
    set("color", this.color, 4);
    set("skinWeight", this.weights, 4);
    geometry.setAttribute("skinIndex", new BufferAttribute(new Uint8Array(this.bones), 4));
    geometry.setIndex(this.index);
    const moves = skin.morphAttributes.position;
    if (moves && this.follows.some((i) => i >= 0)) {
      geometry.morphTargetsRelative = true;
      geometry.morphAttributes.position = moves.map((move) => {
        const offsets = new Float32Array(this.position.length);
        this.follows.forEach((from, i) => {
          if (from < 0) return;
          for (let k = 0; k < 3; k++) offsets[i * 3 + k] = move.getComponent(from, k);
        });
        return new BufferAttribute(offsets, 3);
      });
    }
    return geometry;
  }
}

interface Fur {
  color: Color;
  layers: number;
  /** How thick it grows at a place on the face map, 0 to 1. */
  grows: (x: number, v: number) => number;
  /** Hairs per width of the face map, across and along. */
  fine: readonly [number, number];
  /** How far the tip of a hair is from its root. */
  reach: (at: Vector, normal: Vector, x: number, v: number) => Vector;
  tuck?: (position: Float32Array) => Float32Array;
  /** Nothing grows above this, where a hat hides it. */
  below?: number;
}

/** Hairs lie over each other, so they catch light from above even where the skin faces down. */
const lit = (n: Vector): Vector => {
  const y = n[1] * 0.45 + 0.35;
  const length = Math.hypot(n[0], y, n[2]) || 1;
  return [n[0] / length, y / length, n[2] / length];
};

/** Presses hair inside a hat. It may stand out again below the rim by `looseness`. */
const tuckHair = (
  position: Float32Array,
  { lining, gap }: NonNullable<HairJob["hat"]>,
  looseness: number,
): Float32Array => {
  const tucked = settleHead(
    tuckUnder(unsettleHead(position), lining, gap * 0.4, undefined, looseness),
  );
  return position.map((value, i) => (position[i - (i % 3) + 1] > ABOVE_NECK ? tucked[i] : value));
};

/** Covers a part of the skin with hairs that stand on it. */
const growFur = (hair: Hairdresser, skin: BufferGeometry, fur: Fur): void => {
  const { position, normal, uv, sheet, color: shade, skinIndex, skinWeight } = skin.attributes;
  const { color, layers, grows, fine, reach, tuck, below = Infinity } = fur;
  const density = Array.from({ length: position.count }, (_, i) =>
    sheet.getX(i) === 0 && position.getY(i) < below
      ? grows(Math.abs(uv.getX(i) - 0.5), uv.getY(i))
      : 0,
  );
  const triangles: number[] = [];
  const corners = skin.index!.array;
  for (let t = 0; t < corners.length; t += 3)
    if (density[corners[t]] + density[corners[t + 1]] + density[corners[t + 2]] > 0.06)
      triangles.push(corners[t], corners[t + 1], corners[t + 2]);
  const used = [...new Set(triangles)];
  const tips = used.map((i) => {
    const at: Vector = [position.getX(i), position.getY(i), position.getZ(i)];
    const n: Vector = [normal.getX(i), normal.getY(i), normal.getZ(i)];
    return { i, at, n, tip: reach(at, n, Math.abs(uv.getX(i) - 0.5), uv.getY(i)) };
  });
  for (let layer = 1; layer <= layers; layer++) {
    const t = layer / layers;
    let placed = new Float32Array(used.length * 3);
    tips.forEach(({ i, at, tip }, k) => {
      // A hair leaves the skin straight and then bends over.
      const share = Math.sqrt(density[i]);
      for (let a = 0; a < 3; a++) placed[k * 3 + a] = at[a] + tip[a] * t * share;
      placed[k * 3 + 1] -= Math.hypot(...tip) * 0.35 * t * t * share;
    });
    if (tuck) placed = tuck(placed) as Float32Array<ArrayBuffer>;
    const row = new Map<number, number>();
    tips.forEach(({ i, n }, k) => {
      const at: Vector = [placed[k * 3], placed[k * 3 + 1], placed[k * 3 + 2]];
      const thin = 1 - Math.min(1, density[i]);
      const place = hair.add(
        at,
        lit(n),
        [uv.getX(i) * fine[0], uv.getY(i) * fine[1] + 0.05 * t],
        color,
        // Less light gets down between the hairs.
        (0.75 + 0.45 * t) * shade.getX(i),
        Math.min(1.1, 0.12 + 0.72 * t + 0.9 * thin * thin),
        [0, 1, 2, 3].map((c) => skinIndex.getComponent(i, c)),
        [0, 1, 2, 3].map((c) => skinWeight.getComponent(i, c)),
        i,
      );
      row.set(i, place);
    });
    for (const corner of triangles) hair.index.push(row.get(corner)!);
  }
};

const growBeard = (hair: Hairdresser, { skin, features, level }: HairJob, color: Color): void => {
  const { beard } = features;
  const depth = beard && BEARD_DEPTH[beard];
  if (!depth) return;
  const long = beard === "long";
  growFur(hair, skin, {
    color,
    layers: Math.ceil(LAYERS[level] * (long ? 2 : beard === "full" ? 1.2 : 0.7)),
    grows: BEARDS[beard],
    fine: [7, 6],
    reach: (_, n, x, v) => {
      // Fuller on the chin than up the cheeks, and never over the lips.
      const chin = (1 - smooth(0.06, 0.17, x)) * (1 - smooth(0.555, 0.6, v));
      const size = depth * (0.35 + 0.65 * chin);
      const lip = smooth(0.585, 0.6, v) * (1 - smooth(0.06, 0.1, x));
      const out = size * (1 - 0.6 * lip);
      const hang = long ? 0.05 * chin : beard === "full" ? 0.012 * chin : 0;
      return [n[0] * out, n[1] * out - hang, n[2] * out + 0.25 * hang];
    },
  });
};

const DEGREES = 180 / Math.PI;
/** The middle of the skull, on a head that has settled on its neck. */
const MIDDLE = settleHead(new Float32Array(SKULL));
const wornAt = (around: number, y: number, out: number): Vector => {
  const angle = around / DEGREES;
  // Find how far out the skull is at this height.
  const up = y - MIDDLE[1];
  let flat = 0.08;
  for (let step = 0; step < 6; step++) {
    const r = skullRadius(around, Math.atan2(up, flat) * DEGREES) * (1 + LARGER);
    flat = Math.sqrt(Math.max(0.03 ** 2, r * r - up * up));
  }
  return [Math.sin(angle) * (flat + out), y, MIDDLE[2] + Math.cos(angle) * (flat + out)];
};

/** Where hair stops clinging to the head and hangs down. */
const NAPE = 1.64;
const FALLS = 1.68;
/** Hair above this is always inside a hat. */
const COVERED = 1.785;
/** The top of the shoulders and the back of the shirt, which hair lies on. */
const SHIRT = 1.585;
const hangAt = (around: number, y: number, out: number): Vector => {
  // The skull curves in at the bottom, but hair falls straight from its widest place.
  const at = wornAt(around, Math.max(y, FALLS), out);
  at[1] = y;
  if (y >= NAPE) return at;
  const [sideways, back] = [Math.sin(around / DEGREES), Math.cos(around / DEGREES)];
  const below = NAPE - y;
  // It comes in a little toward the neck, and then rests on the shirt.
  const wide = -0.2 * below + Math.max(0, SHIRT - y) * 1.05;
  return [at[0] + sideways * wide, y, at[2] + back * wide];
};
/** Long hair turns with the head at the top and stays on the back at its ends. */
const hangWeights = (y: number): readonly [number[], number[]] => {
  const chest = 0.75 * (1 - smooth(1.52, 1.61, y));
  const neck = (1 - chest) * 0.5 * (1 - smooth(1.57, 1.66, y));
  return [[HEAD, NECK, CHEST, 0], [1 - chest - neck, neck, chest, 0]]; // prettier-ignore
};
/** Everything hangs from inside the hat. Helmets reach further down at the sides. */
const UNDER_HAT = 1.745;
const lowestOf = (length: number): number => 1.665 - 0.15 * length;

/** Hair that hangs down behind the ears and over the neck, in a few thin sheets. */
const hangSheets = (hair: Hairdresser, job: HairJob, color: Color, wavy: boolean): void => {
  const { features, level } = job;
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const lowest = lowestOf(hairLength);
  const [sheets, columns, rows] = { near: [6, 34, 12], mid: [3, 20, 8], far: [1, 12, 5] }[level];
  const thick = (wavy ? 0.026 : 0.013) * (0.6 + 0.4 * hairLength);
  for (let sheet = 0; sheet < sheets; sheet++) {
    const t = sheets === 1 ? 0.4 : sheet / (sheets - 1);
    const first = hair.follows.length;
    for (let row = 0; row <= rows; row++)
      for (let column = 0; column <= columns; column++) {
        const across = (column / columns) * 2 - 1;
        // From behind one ear to behind the other.
        const around = 180 + across * 84;
        const side = Math.abs(across);
        // Shorter toward the front, and no sheet ends where another does.
        const end =
          lowest +
          0.01 * side +
          0.045 * side ** 5 +
          0.012 * t * Math.sin(column * 2.4 + sheet * 1.7);
        const down = row / rows;
        const y = UNDER_HAT + (end - UNDER_HAT) * down;
        const wave = wavy ? 0.004 * Math.sin(down * 14 + column * 0.9 + sheet) : 0;
        const puff = thick * t * smooth(0, 0.35, down) * (1 - 0.35 * smooth(0.75, 1, down));
        // Hair falls in locks, some a little further out and lighter than their neighbors.
        const lock = Math.sin(column * 1.9 + sheet * 2.3) * Math.sin(column * 0.7 + sheet);
        const at = hangAt(around, y, 0.004 + puff + wave + 0.0025 * lock * down);
        const angle = around / DEGREES;
        const [bones, weights] = hangWeights(y);
        const edge = Math.max(smooth(0.86, 1, side), smooth(0.8, 1, down));
        hair.add(
          at,
          [Math.sin(angle) * 0.96, 0.25, Math.cos(angle) * 0.96],
          [across * 1.1 + sheet * 0.37, y * 3.2 + sheet * 0.21],
          color,
          (0.5 + 0.5 * t) * (0.55 + 0.45 * smooth(0, 0.3, down)) * (1 + 0.18 * lock),
          Math.min(1.1, 0.02 + 0.5 * t + (wavy ? 0.8 : 1.05) * edge),
          bones,
          weights,
        );
      }
    grid(hair, first, columns, rows);
    putUnderHat(hair, first, job.hat, wavy ? 0.7 : 0.25);
  }
};

/** Pulls hanging hair in where it comes out from under a hat. */
const putUnderHat = (hair: Hairdresser, first: number, hat: HairJob["hat"], looseness: number) => {
  if (!hat) return;
  const loose = new Float32Array(hair.position.slice(first * 3));
  const tucked = tuckHair(loose, hat, looseness);
  tucked.forEach((value, i) => (hair.position[first * 3 + i] = value));
};

const grid = (hair: Hairdresser, first: number, columns: number, rows: number): void => {
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = first + row * (columns + 1) + column;
      const b = a + columns + 1;
      hair.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
};

interface Rope {
  /** The middle of the rope from its root, 0, to its tip, 1. */
  path: (t: number) => Vector;
  thick: (t: number) => number;
  rows: number;
  sides: number;
  color: Color;
  light: number;
  /** How high a hair must be to show, along the rope. */
  height: (t: number) => number;
  uv: readonly [number, number];
}
const rope = (hair: Hairdresser, { path, thick, rows, sides, color, light, height, uv }: Rope) => {
  const first = hair.follows.length;
  for (let row = 0; row <= rows; row++) {
    const t = row / rows;
    const at = path(t);
    const [bones, weights] = hangWeights(at[1]);
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2;
      const n: Vector = [Math.sin(angle), 0, Math.cos(angle)];
      hair.add(
        [at[0] + n[0] * thick(t), at[1], at[2] + n[2] * thick(t)],
        n,
        [(side / sides) * uv[0], t * uv[1]],
        color,
        light * (0.6 + 0.4 * smooth(0, 0.3, t)),
        height(t),
        bones,
        weights,
      );
    }
  }
  grid(hair, first, sides, rows);
};

const vary = (i: number): number => {
  const n = Math.sin(i * 127.1 + 11.7) * 43758.5453;
  return n - Math.floor(n);
};

const hangDreads = (hair: Hairdresser, job: HairJob, color: Color): void => {
  const { features, level, hat } = job;
  const top = hair.follows.length;
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const lowest = lowestOf(hairLength);
  const [count, rows, sides] = { near: [46, 7, 6], mid: [30, 4, 4], far: [16, 2, 3] }[level];
  const thick = 0.0058 * Math.sqrt(46 / count);
  for (let i = 0; i < count; i++) {
    const around = 180 - ((i + 0.5) / count - 0.5) * 2 * 84 + (vary(i) - 0.5) * 5;
    const out = 0.004 + 0.016 * vary(i + 50);
    const end = lowest + 0.035 * vary(i + 100) - 0.01;
    const sway = (vary(i + 150) - 0.5) * 9;
    rope(hair, {
      path: (t) => hangAt(around + sway * t, UNDER_HAT + (end - UNDER_HAT) * t, out),
      thick: (t) => thick * (0.85 + 0.15 * Math.sin(t * 22 + i)) * (1 - 0.6 * smooth(0.88, 1, t)),
      rows,
      sides,
      color,
      light: 0.75 + 0.35 * vary(i + 200),
      height: () => 0,
      uv: [0.25, 1 + hairLength],
    });
  }
  putUnderHat(hair, top, hat, 0.35);
};

const tieTail = (hair: Hairdresser, { features, level, hat }: HairJob, color: Color): void => {
  const { hairLength = USUAL_HAIR_LENGTH } = features;
  const [layers, rows, sides] = { near: [4, 12, 12], mid: [2, 7, 8], far: [1, 4, 5] }[level];
  // Out over the strap of a cap, or from under a helmet.
  const from = hat?.helmet ? 1.672 : 1.722;
  const start = wornAt(180, from, -0.004);
  const length = 0.09 + 0.12 * hairLength;
  for (let layer = 0; layer < layers; layer++) {
    const s = layers === 1 ? 0.5 : layer / (layers - 1);
    rope(hair, {
      path: (t) => {
        const y = from + 0.012 * Math.sin(Math.min(1, t * 4) * Math.PI) - length * t * t ** 0.2;
        const clear = Math.max(0, SHIRT - 0.01 - y) * 0.95;
        return [0, y, start[2] - 0.034 * smooth(0, 0.3, t) - clear];
      },
      thick: (t) =>
        (0.013 + 0.01 * smooth(0.1, 0.45, t)) * (1 - 0.6 * smooth(0.6, 1, t)) * (0.6 + 0.4 * s),
      rows,
      sides,
      color,
      light: 0.6 + 0.4 * s,
      height: (t) => 0.02 + 0.4 * s + 0.5 * smooth(0.7, 1, t),
      uv: [0.5, 1.2 + hairLength],
    });
  }
};

/** Millimetres off the scalp, and how strongly it grows with the length. */
const SCALP: Partial<Record<HairStyle, readonly [base: number, more: number]>> = {
  buzz: [0.0015, 0],
  straight: [0.005, 0.004],
  curly: [0.009, 0.026],
  dreadlocks: [0.005, 0],
  ponytail: [0.003, 0],
};

const growScalp = (hair: Hairdresser, job: HairJob, color: Color): void => {
  const { skin, features, level, hat } = job;
  const { hair: style, hairLength = USUAL_HAIR_LENGTH } = features;
  const depth = style && SCALP[style];
  if (!depth) return;
  const long = depth[0] + depth[1] * hairLength;
  const curls = style === "curly";
  growFur(hair, skin, {
    color,
    layers: Math.max(1, Math.round(LAYERS[level] * (style === "buzz" ? 0.4 : curls ? 1.4 : 0.8))),
    grows: hairZone,
    fine: curls ? [6, 6] : [5, 5],
    reach: (_, n) => [n[0] * long, n[1] * long, n[2] * long],
    tuck: hat ? (at) => tuckHair(at, hat, curls ? 0.7 : 0.25) : undefined,
    below: hat ? COVERED : undefined,
  });
};

/** From this length on, straight and curly hair hangs down instead of ending at the neck. */
const HANGS = 0.12;

export const layOf = ({ hair }: PlayerFeatures): HairLay =>
  hair === "curly" || hair === "dreadlocks" ? "curly" : "straight";

/** The hair and beard that stand off somebody's skin, or null if all of it is painted on. */
export const growHair = (job: HairJob): BufferGeometry | null => {
  const { features, hairColor } = job;
  const { hair: style, hairLength = USUAL_HAIR_LENGTH } = features;
  const own = new Color(features.hairColor ?? hairColor);
  const hair = new Hairdresser();
  growBeard(hair, job, new Color(features.beardColor ?? own));
  growScalp(hair, job, own);
  if ((style === "straight" || style === "curly") && hairLength > HANGS)
    hangSheets(hair, job, own, style === "curly");
  if (style === "dreadlocks") hangDreads(hair, job, own);
  if (style === "ponytail") tieTail(hair, job, own);
  return hair.index.length > 0 ? hair.finish(job.skin) : null;
};
