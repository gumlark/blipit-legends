import found from "./brows.json";
import { smooth } from "./faceZones";

/** One eyebrow, from the nose outward: the middle of it and half its height, at the places in `AT`. */
export type BrowLine = readonly (readonly number[])[];
/** Somebody's eyebrows on their face map, the one on the left of the map first. */
export type Brows = readonly BrowLine[];

/** How far from the middle of the face, as in scripts/characters/brows.py, which finds them. */
const AT = [0.018, 0.03, 0.045, 0.06, 0.075, 0.09, 0.105, 0.118, 0.13];
/** No eyebrow is outside of this part of a face map. */
export const BROWS_WITHIN = { across: 0.142, low: 0.7, high: 0.8 };

/** Every man's are somewhere else, so one place for all of them would miss most. */
export const browsOf = (face: string): Brows | undefined =>
  (found as Readonly<Record<string, Brows>>)[face];

/** The middle and half the height of an eyebrow, `x` from the middle of the face. */
export const browAt = (line: BrowLine, x: number, out: [number, number]): [number, number] => {
  let i = 0;
  while (i < AT.length - 2 && AT[i + 1] < x) i++;
  const share = Math.min(1, Math.max(0, (x - AT[i]) / (AT[i + 1] - AT[i])));
  for (let k = 0; k < 2; k++) out[k] = line[i][k] + (line[i + 1][k] - line[i][k]) * share;
  return out;
};

/** 1 on an eyebrow that is `thicker` times as high, 0 beside it. */
export const browZone = (line: BrowLine, x: number, v: number, thicker = 1): number => {
  const [middle, half] = browAt(line, x, [0, 0]);
  const reach = half * Math.max(1, thicker);
  return (
    (1 - smooth(1.25 * reach, 1.25 * reach + 0.005, Math.abs(v - middle))) *
    smooth(0.006, 0.016, x) *
    (1 - smooth(0.126, 0.14, x))
  );
};
