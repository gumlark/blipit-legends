import type { HairStyle } from "@blipit/league";
import { Color, SRGBColorSpace } from "three";

import { smooth } from "./faceZones";

interface Picture {
  size: number;
  data: Uint8ClampedArray;
}
export interface Sideburn {
  /** What the head looks like where a beard ends: hair, hair cut close, or skin. */
  color: [r: number, g: number, b: number];
  /** How much of that is skin, from 0 to 1. */
  bare: number;
}

/** Between the ear and the temple, right above every beard. */
const ABOVE = { x: [0.187, 0.212], v: [0.738, 0.772] } as const;
/** On the cheek under the eye, where no beard and no hair is. */
const CHEEK = { x: [0.105, 0.13], v: [0.63, 0.66] } as const;

const averageOf = ({ size, data }: Picture, { x, v }: typeof ABOVE | typeof CHEEK) => {
  const sum: Sideburn["color"] = [0, 0, 0];
  let count = 0;
  for (let row = Math.floor(size * (1 - v[1])); row <= size * (1 - v[0]); row++)
    for (const side of [-1, 1])
      for (let away = x[0]; away <= x[1]; away += 1 / size) {
        const at = (row * size + Math.floor((0.5 + side * away) * size)) * 4;
        for (let k = 0; k < 3; k++) sum[k] += data[at + k];
        count++;
      }
  return sum.map((value) => value / Math.max(1, count)) as Sideburn["color"];
};

/** How much skin there is above a beard in a photograph. */
const bareIn = (photo: Picture): number => {
  const [hair, skin] = [averageOf(photo, ABOVE), averageOf(photo, CHEEK)];
  const off = Math.hypot(...hair.map((c, k) => c - skin[k])) / (Math.max(...skin) + 1);
  return 1 - smooth(0.1, 0.3, off);
};

/**
 * What a beard has to go over into, from a face with everything above it painted. Dyed blond is as
 * light as skin, so the photograph from before says whether there is any hair.
 */
export const sideburnOf = (face: Picture, photo: Picture, style?: HairStyle): Sideburn => ({
  color: averageOf(face, ABOVE),
  bare: style ? Number(style === "shaved") : bareIn(photo),
});

/** The color as light, for single hairs, which the tint of the skin doesn't reach. */
export const lightOf = ({ color: [r, g, b] }: Sideburn, tint: number): Color =>
  new Color().setRGB(r / 255, g / 255, b / 255, SRGBColorSpace).multiplyScalar(tint);

/** Heights on the map between which a beard turns into the hair on the head. */
const JAW = 0.54;
const EAR_TOP = 0.725;
/** How far from its turn a hair begins to change. */
const SOFT = 0.35;

/**
 * How much a hair takes after the head rather than the beard: none on the jaw, every one at the
 * top of the ear. `hair` is a number of its own from 0 to 1, so that the colors go into each other
 * hair by hair and never meet in a line.
 */
export const takesAfterHead = (x: number, v: number, hair: number): number => {
  const up = Math.min(1, Math.max(0, (v - JAW) / (EAR_TOP - JAW)));
  const place = smooth(0.12, 0.165, x) * up;
  if (place <= 0) return 0;
  return smooth(hair - SOFT, hair + SOFT, place * (1 + 2 * SOFT) - SOFT);
};
