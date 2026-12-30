import type { BeardStyle } from "@blipit/league";

/**
 * Where things are on a face map. All the photographed men share one layout: `x` is how far from
 * the middle, 0 to 0.5, and `v` how far up, 0 to 1. The nose tip is at 0, 0.65.
 */
export type Zone = (x: number, v: number) => number;

type Line = readonly (readonly [x: number, v: number])[];

const at = (line: Line, x: number): number => {
  const next = line.findIndex(([end]) => end >= x);
  if (next < 0) return line[line.length - 1][1];
  if (next === 0) return line[0][1];
  const [[x0, v0], [x1, v1]] = [line[next - 1], line[next]];
  return v0 + ((v1 - v0) * (x - x0)) / (x1 - x0);
};
export const smooth = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
/** 1 inside an ellipse, fading out around its edge. */
const oval = (x: number, v: number, [cx, cv, rx, rv]: readonly number[], fade = 0.2): number =>
  1 - smooth(1 - fade, 1 + fade, Math.hypot((x - cx) / rx, (v - cv) / rv));

const EAR = [0.253, 0.655, 0.039, 0.06];
export const earZone: Zone = (x, v) => oval(x, v, EAR, 0.1);
/** Where long hair falls over the ear, but not the shadows inside it or behind its lobe. */
export const overEarZone: Zone = (x, v) =>
  (1 - oval(x, v, [EAR[0], EAR[1], 0.033, 0.053], 0.2)) * smooth(0.64, 0.67, v);
/** The ear of the model, which begins a little further back than those in the photographs. */
const EAR_OUTLINE = [0.264, 0.655, 0.036, 0.06];

/** A barber's outline: across the forehead, down the sideburns, round the ears and the nape. */
const HAIRLINE: Line = [
  [0, 0.875],
  [0.13, 0.85],
  [0.15, 0.79],
  [0.17, 0.735],
  [0.185, 0.69],
  [0.194, 0.655],
  [0.224, 0.65],
  [0.234, 0.71],
  [0.285, 0.715],
  [0.31, 0.63],
  [0.35, 0.585],
  [0.5, 0.562],
];
export const hairZone: Zone = (x, v) => {
  const line = at(HAIRLINE, x);
  // Clippers leave a soft edge at the nape and a sharper one at the forehead.
  const soft = x > 0.28 ? 0.022 : 0.01;
  return smooth(line - soft, line + soft, v) * (1 - oval(x, v, EAR_OUTLINE, 0.04));
};

/** Where the hair is certain, well inside its edge: pale hair looks like skin there. */
export const deepHairZone: Zone = (x, v) => {
  const line = at(HAIRLINE, x);
  return smooth(line, line + 0.08, v) * (1 - oval(x, v, EAR_OUTLINE, 0.04));
};

/** Everywhere any of the photographed men has hair on his head. */
const WILD: Line = [
  [0, 0.8],
  [0.1, 0.8],
  [0.135, 0.755],
  [0.15, 0.68],
  [0.168, 0.59],
  [0.185, 0.57],
  [0.215, 0.56],
  [0.27, 0.56],
  [0.33, 0.5],
  [0.5, 0.475],
];
export const wildHairZone: Zone = (x, v) => {
  const line = at(WILD, x);
  return Math.max(
    smooth(line - 0.012, line + 0.012, v) * (1 - earZone(x, v)),
    hairZone(x, v) * smooth(0.17, 0.2, x) * (1 - smooth(0.24, 0.27, x)),
  );
};
/**
 * The back of the neck. The photographs end there, each at its own height, with a dark edge or the
 * ends of long hair, so it is painted over for whoever gets other hair or another color.
 */
export const napeZone: Zone = (x, v) =>
  Math.max(
    smooth(0.29, 0.35, x) * (1 - smooth(0.515, 0.535, v)),
    smooth(0.17, 0.23, x) * (1 - smooth(0.44, 0.47, v)),
  );
export const shavedZone: Zone = (x, v) => Math.max(wildHairZone(x, v), napeZone(x, v));

/** Long locks that are modelled apart from a head are photographed here, from the left edge. */
export const LOCKS = { beside: 0.36, below: 0.33 };

const LIPS = [0, 0.596, 0.058, 0.02];
export const lipsZone: Zone = (x, v) => oval(x, v, LIPS, 0.12);
/** Hair grows right up to the red of the lips. */
const bareLips: Zone = (x, v) => oval(x, v, [0, 0.596, 0.053, 0.0165], 0.12);

/** Everywhere a beard can grow. */
const JAW_TOP: Line = [
  [0, 0.643],
  [0.03, 0.64],
  [0.055, 0.63],
  [0.08, 0.612],
  [0.13, 0.625],
  [0.18, 0.66],
  [0.2, 0.7],
  [0.21, 0.7],
];
const JAW_BOTTOM: Line = [
  [0, 0.42],
  [0.08, 0.43],
  [0.14, 0.462],
  [0.19, 0.51],
  [0.215, 0.56],
];
const between =
  (top: Line, bottom: Line, soft: number): Zone =>
  (x, v) =>
    smooth(at(bottom, x) - soft, at(bottom, x) + soft, v) *
    (1 - smooth(at(top, x) - soft, at(top, x) + soft, v)) *
    (1 - smooth(0.203, 0.217, x)) *
    (1 - bareLips(x, v));
export const jawZone: Zone = between(JAW_TOP, JAW_BOTTOM, 0.012);

/**
 * Where a photographed beard goes when it is shaved off: a little further than one is grown, up to
 * where sideburns end, and with a wide edge, over which somebody's own skin takes over.
 */
const SHAVED_TOP: Line = [
  [0, 0.643],
  [0.03, 0.643],
  [0.055, 0.638],
  [0.08, 0.645],
  [0.12, 0.665],
  [0.15, 0.68],
  [0.175, 0.668],
  [0.25, 0.675],
];
const SHAVED_BOTTOM: Line = [
  [0, 0.4],
  [0.08, 0.41],
  [0.15, 0.43],
  [0.2, 0.49],
  [0.25, 0.55],
];
export const razorZone: Zone = (x, v) => {
  const top = at(SHAVED_TOP, x);
  const bottom = at(SHAVED_BOTTOM, x);
  // Closely round the nose. Across a cheek, and where a sideburn thins out, there is more room.
  const soft = 0.006 + 0.014 * smooth(0.06, 0.12, x);
  return (
    smooth(bottom, bottom + 0.05, v) *
    (1 - smooth(top - soft, top + soft, v)) *
    (1 - smooth(0.212, 0.24, x)) *
    (1 - earZone(x, v)) *
    (1 - bareLips(x, v))
  );
};
/** … and the same place where only the hair on his head goes: his own beard thins out toward it. */
export const besideBeard: Zone = (x, v) =>
  shavedZone(x, v) * (1 - razorZone(x, v) * (1 - smooth(0.575, 0.635, v)));

const mustache: Zone = (x, v) => {
  // Above the lip, and a little way down beside the corners of the mouth.
  const top = 0.64 - 1.9 * x * x - 0.12 * x;
  const bottom = x < 0.05 ? 0.609 - 0.1 * x : 0.604 - 1.6 * (x - 0.05);
  const across = 1 - smooth(0.062, 0.076, x);
  const parting = 0.75 + 0.25 * smooth(0, 0.008, x);
  return smooth(bottom - 0.004, bottom + 0.004, v) * (1 - smooth(top - 0.006, top + 0.004, v)) * across * parting; // prettier-ignore
};
const goatee: Zone = (x, v) => {
  const ring = oval(x, v, [0, 0.568, 0.083, 0.082], 0.09) * (1 - smooth(0.6, 0.612, v));
  // Bare skin beside the tuft under the lower lip.
  const bare = oval(x, v, [0.026, 0.572, 0.016, 0.012], 0.4);
  return Math.max(mustache(x, v), ring * (1 - 0.85 * bare) * (1 - bareLips(x, v)));
};
const NEAT_TOP: Line = [
  [0, 0.572],
  [0.045, 0.572],
  [0.075, 0.6],
  [0.12, 0.597],
  [0.155, 0.63],
  [0.174, 0.69],
  [0.186, 0.76],
];
const NEAT_BOTTOM: Line = [
  [0, 0.462],
  [0.08, 0.468],
  [0.14, 0.492],
  [0.185, 0.525],
  [0.21, 0.56],
  [0.225, 0.6],
];
/** Back to the ear, and up beside it into the hair on the head, thinner and thinner. */
const intoSideburns =
  (top: Line, bottom: Line, soft: number): Zone =>
  (x, v) =>
    smooth(at(bottom, x) - soft, at(bottom, x) + soft, v) *
    (1 - smooth(at(top, x) - soft, at(top, x) + soft, v)) *
    (1 - smooth(0.215, 0.228, x)) *
    (1 - smooth(0.635, 0.735, v)) *
    (1 - oval(x, v, EAR_OUTLINE, 0.06)) *
    (1 - bareLips(x, v));
const cheeks = intoSideburns(NEAT_TOP, NEAT_BOTTOM, 0.011);
const neat: Zone = (x, v) => Math.max(cheeks(x, v), goatee(x, v));
const STRAP_TOP: Line = [
  [0, 0.53],
  [0.08, 0.538],
  [0.13, 0.553],
  [0.16, 0.6],
  [0.174, 0.66],
  [0.186, 0.76],
];
const strap = intoSideburns(STRAP_TOP, NEAT_BOTTOM, 0.006);
const STUBBLE_TOP: Line = [...JAW_TOP.slice(0, 5), [0.16, 0.65], [0.172, 0.69], [0.18, 0.76]];
const STUBBLE_BOTTOM: Line = [...JAW_BOTTOM.slice(0, 3), [0.19, 0.505], [0.225, 0.57]];
const stubble = intoSideburns(STUBBLE_TOP, STUBBLE_BOTTOM, 0.012);

/** Where each beard grows, and how thick, from 0 to 1. */
export const BEARDS: Readonly<Record<BeardStyle, Zone>> = {
  shaved: () => 0,
  stubble: (x, v) => 0.42 * stubble(x, v),
  mustache,
  goatee,
  chinstrap: strap,
  short: (x, v) => 0.85 * neat(x, v),
  full: neat,
  long: neat,
};
/** Metres that the hairs of each beard stand out. Shorter ones are only painted. */
export const BEARD_DEPTH: Readonly<Partial<Record<BeardStyle, number>>> = {
  mustache: 0.004,
  goatee: 0.005,
  chinstrap: 0.004,
  short: 0.004,
  full: 0.011,
  long: 0.018,
};

const maps = new Map<Zone, Map<number, Uint8Array>>();

/**
 * A zone worked out for every pixel of the left half of a face map, from 0 to 255, one row after
 * another. Every face shares the layout, so the next one that is painted needs no more geometry.
 */
export const zoneMap = (zone: Zone, size: number): Uint8Array => {
  const sizes = maps.get(zone) ?? new Map<number, Uint8Array>();
  maps.set(zone, sizes);
  const known = sizes.get(size);
  if (known) return known;
  const half = size / 2;
  const map = new Uint8Array(half * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < half; x++)
      map[y * half + x] = Math.round(255 * zone(0.5 - (x + 0.5) / size, 1 - (y + 0.5) / size));
  sizes.set(size, map);
  return map;
};
