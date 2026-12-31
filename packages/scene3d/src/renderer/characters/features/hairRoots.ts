import type { PlayerFeatures } from "@blipit/league";
import type { BufferGeometry, Color } from "three";

import type { Cosmetic } from "../../../timeline/cosmetic";
import type { QualityLevel } from "../../types";
import type { Level } from "../assets";
import { ABOVE_NECK, settleHead, unsettleHead } from "../head";
import { RIG_BONES } from "../rig";
import { type Lining, SKULL, tuckUnder } from "../tuck";
import { earZone } from "./faceZones";
import type { Hairdresser } from "./hairdresser";
import type { Vector } from "./hairFall";
import { HAIR_BONES, type Hold } from "./hairSwing";
import type { Shirt } from "./shirt";

export interface HairJob {
  /** The skin as it is worn: resized, tucked under the hat and settled on the neck. */
  skin: BufferGeometry;
  features: PlayerFeatures;
  /** Colors for whatever has none of its own. */
  hairColor: number;
  /** What a beard goes over into beside the ears, if not into hair of its own color. */
  sideburn?: { color: Color; bare: number } | null;
  level: Level;
  quality: QualityLevel;
  hat: { lining: Lining; gap: number } | null;
  shirt: Shirt;
}

/** Hairs that are drawn, compared to a close look at the best picture that phones don't show. */
const MANY: Record<QualityLevel, number> = { low: 0.35, medium: 0.6, high: 1, ultra: 1.3 };
const HAIRS: Record<Level, number> = { near: 1, mid: 0.14, far: 0 };
/** Fewer hairs are wider, so that they cover as much. */
export const amount = (job: HairJob): { share: number; wider: number } => {
  const { level, quality, features } = job;
  const { hair, beard } = features;
  // Whoever has much of both gets a little less of each, so that nobody is too much to draw.
  const both = (beard === "full" || beard === "long") && hair && hair !== "buzz" ? 0.82 : 1;
  const share = MANY[level === "near" ? quality : "high"] * HAIRS[level] * both;
  return { share, wider: share > 0 ? Math.min(3, share ** -0.5) : 1 };
};

export const add = (a: Vector, b: Vector, times = 1): Vector => [
  a[0] + b[0] * times,
  a[1] + b[1] * times,
  a[2] + b[2] * times,
];
export const unit = (a: Vector): Vector => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** The part of `a` that runs along a surface. */
export const flatOn = (a: Vector, n: Vector): Vector =>
  add(a, n, -(a[0] * n[0] + a[1] * n[1] + a[2] * n[2]));

/** Hairs lie over each other, so they catch light from above even where the skin faces down. */
export const lit = (n: Vector): Vector => unit([n[0], n[1] * 0.6 + 0.22, n[2]]);

/** Presses hair inside a hat. It may stand out again below the rim by `looseness`. */
const tuckHair = (
  position: Float32Array,
  { lining, gap }: NonNullable<HairJob["hat"]>,
  looseness: number,
): Float32Array => {
  const tucked = settleHead(tuckUnder(unsettleHead(position), lining, gap * 0.4, looseness));
  return position.map((value, i) => (position[i - (i % 3) + 1] > ABOVE_NECK ? tucked[i] : value));
};
export const tuckPaths = (paths: Vector[][], hat: HairJob["hat"], looseness: number): void => {
  if (!hat) return;
  const tucked = tuckHair(new Float32Array(paths.flat(2)), hat, looseness);
  let i = 0;
  for (const path of paths) for (const at of path) for (let k = 0; k < 3; k++) at[k] = tucked[i++];
};

/** Metres inside its rim from which on nobody can see under a hat. */
const INSIDE = 0.006;
export const isUnder = (at: Vector, hat: HairJob["hat"]): boolean => {
  if (!hat || at[1] < ABOVE_NECK) return false;
  const [x, y, z] = unsettleHead(new Float32Array(at)).map((value, k) => value - SKULL[k]);
  return hat.lining.reach(x, y, z) < Infinity && hat.lining.reach(x, y - INSIDE, z) < Infinity;
};

/** How far down a hat reaches at a place around the head, in degrees from the face. */
export const edgeOf = ({ lining }: NonNullable<HairJob["hat"]>, around: number): number => {
  const turn = (around * Math.PI) / 180;
  let lowest = Infinity;
  for (let up = 0; up > -70; up -= 0.5) {
    const rise = (up * Math.PI) / 180;
    const [y, flat] = [Math.sin(rise), Math.cos(rise)];
    const far = lining.reach(Math.sin(turn) * flat, y, Math.cos(turn) * flat);
    if (far < Infinity) lowest = Math.min(lowest, far * y);
  }
  return settleHead(new Float32Array([0, SKULL[1] + lowest, 0]))[1];
};

/** Below this, hair is out from under the hat. */
const OUT = 1.72;
/** Hair comes out from under a hat, over the nape and onto the shirt in one easy curve. */
export const ease = (paths: Vector[][]): void => {
  for (const path of paths)
    for (let pass = 0; pass < 3; pass++)
      for (let i = 1; i < path.length - 1; i++) {
        if (path[i][1] > OUT) continue;
        for (const k of [0, 2]) path[i][k] = path[i][k] / 2 + (path[i - 1][k] + path[i + 1][k]) / 4;
      }
};
/** What lies under single hairs has to be a little further inside the hat than they are. */
export const deeper = (hat: HairJob["hat"]): HairJob["hat"] => hat && { ...hat, gap: hat.gap * 4 };

const HOLDS = new Map(HAIR_BONES.map((name, i) => [RIG_BONES.indexOf(name), i]));
/** A corner of the skin, for what grows there. */
export interface Root {
  i: number;
  at: Vector;
  n: Vector;
  x: number;
  v: number;
  thick: number;
  shade: number;
  hold: Hold;
}
export interface Fur {
  /** How thick it grows at a place on the face map, 0 to 1. */
  grows: (x: number, v: number) => number;
  /** Nothing grows above this, where a hat hides it. */
  below?: number;
}
/** The triangles of the skin on which something grows. */
export const plot = (skin: BufferGeometry, { grows, below = Infinity }: Fur): Root[][] => {
  const { position, normal, uv, sheet, color, skinIndex, skinWeight } = skin.attributes;
  const roots = new Map<number, Root>();
  const rootAt = (i: number): Root => {
    const known = roots.get(i);
    if (known) return known;
    const weights = [0, 0, 0];
    for (let k = 0; k < 4; k++)
      weights[HOLDS.get(skinIndex.getComponent(i, k)) ?? 0] += skinWeight.getComponent(i, k);
    const [x, v] = [Math.abs(uv.getX(i) - 0.5), uv.getY(i)];
    const bare = sheet.getX(i) !== 0 || position.getY(i) > below;
    const root: Root = {
      i,
      at: [position.getX(i), position.getY(i), position.getZ(i)],
      n: unit([normal.getX(i), normal.getY(i), normal.getZ(i)]),
      x,
      v,
      thick: bare ? 0 : grows(x, v),
      shade: color.getX(i),
      hold: [[0, 1, 2], weights],
    };
    roots.set(i, root);
    return root;
  };
  const triangles: Root[][] = [];
  const { array } = skin.index!;
  for (let t = 0; t < array.length; t += 3) {
    const corners = [rootAt(array[t]), rootAt(array[t + 1]), rootAt(array[t + 2])];
    if (corners.some(({ thick }) => thick > 0.03)) triangles.push(corners);
  }
  return triangles;
};

/** Skin with less than this has no hair that stands out. */
const BARE = 0.12;
/** From the back of the ears to the front, and from their lowest place to their top, in metres. */
export interface Ears {
  z: readonly [back: number, front: number];
  y: readonly [bottom: number, top: number];
}
export const earsOf = (skin: BufferGeometry): Ears => {
  const { position, uv, sheet } = skin.attributes;
  const [y, z] = [
    [Infinity, -Infinity],
    [Infinity, -Infinity],
  ];
  for (let i = 0; i < position.count; i++) {
    if (sheet.getX(i) !== 0 || earZone(Math.abs(uv.getX(i) - 0.5), uv.getY(i)) < 0.5) continue;
    [y[0], y[1]] = [Math.min(y[0], position.getY(i)), Math.max(y[1], position.getY(i))];
    [z[0], z[1]] = [Math.min(z[0], position.getZ(i)), Math.max(z[1], position.getZ(i))];
  }
  return { y: [y[0], y[1]], z: [z[0], z[1]] };
};
/** How far a hair can go from here before it lies on an ear, less `gap`. A barber cuts it there. */
export const roomBeside = ({ y, z }: Ears, at: Vector, way: Vector, gap: number): number => {
  let [enters, leaves] = [0, Infinity];
  for (const [place, step, [low, high]] of [
    [at[1], way[1], y],
    [at[2], way[2], z],
  ] as const) {
    if (Math.abs(step) < 1e-6) {
      if (place < low || place > high) return Infinity;
      continue;
    }
    const [a, b] = [(low - place) / step, (high - place) / step];
    enters = Math.max(enters, Math.min(a, b));
    leaves = Math.min(leaves, Math.max(a, b));
  }
  return enters > leaves ? Infinity : Math.max(0, enters - gap);
};

/** Places for single hairs, as many as asked for, evenly spread over where they grow. */
export const scatter = (
  plots: Root[][],
  count: number,
  random: Cosmetic,
  grows: Fur["grows"],
): Root[] => {
  const sizes = plots.map(
    ([a, b, c]) =>
      Math.hypot(...cross(add(b.at, a.at, -1), add(c.at, a.at, -1))) *
      (a.thick + b.thick + c.thick),
  );
  const each = sizes.reduce((sum, size) => sum + size, 0) / count;
  const roots: Root[] = [];
  let owed = random.next() * each;
  plots.forEach((corners, t) => {
    for (owed += sizes[t]; owed > each; owed -= each) {
      let [s, r] = [random.next(), random.next()];
      if (s + r > 1) [s, r] = [1 - s, 1 - r];
      const shares = [1 - s - r, s, r];
      const mix = (of: (root: Root) => number) =>
        corners.reduce((sum, corner, k) => sum + of(corner) * shares[k], 0);
      const mixed = (of: (root: Root) => Vector): Vector => [
        mix((c) => of(c)[0]),
        mix((c) => of(c)[1]),
        mix((c) => of(c)[2]),
      ];
      const nearest = corners[shares.indexOf(Math.max(...shares))];
      const [x, v] = [mix((c) => c.x), mix((c) => c.v)];
      // A triangle that reaches from the hairline down the neck is bare for most of its length.
      const thick = Math.min(
        mix((c) => c.thick),
        grows(x, v),
      );
      if (thick < BARE) continue;
      roots.push({
        ...nearest,
        at: mixed(({ at }) => at),
        n: unit(mixed(({ n }) => n)),
        ...{ x, v, thick },
        shade: mix(({ shade }) => shade),
      });
    }
  });
  return roots;
};

/** Solid hair under the single ones, so that no skin shows between them. */
export const pad = (
  hair: Hairdresser,
  plots: Root[][],
  { color, light, height, over, along, hat, looseness = 0, hold }: { color: Color; light: number; height: (root: Root) => Vector; over: number; along: (root: Root) => Vector; hat: HairJob["hat"]; looseness?: number; hold?: (root: Root) => Hold }, // prettier-ignore
): void => {
  const kept = plots.filter((corners) => corners.every(({ thick }) => thick > over));
  const roots = [...new Set(kept.flat())];
  const paths = roots.map((root) => [add(root.at, height(root))]);
  tuckPaths(paths, deeper(hat), looseness);
  const places = new Map(
    roots.map((root, k) => [
      root,
      hair.corner(paths[k][0], lit(root.n), along(root), color, light * root.shade, hold?.(root) ?? root.hold, root.i), // prettier-ignore
    ]),
  );
  for (const [a, b, c] of kept) hair.triangle(places.get(a)!, places.get(b)!, places.get(c)!);
};

/** No two hairs are the same color. */
export const toneOf = (color: Color, random: Cosmetic, spread = 0.3): Color =>
  color.clone().multiplyScalar(1 - spread + 2 * spread * random.next() ** 1.4);
