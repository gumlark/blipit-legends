import type { PlayerFeatures } from "@blipit/league";

import {
  BEARDS,
  browLine,
  browZone,
  earZone,
  hairZone,
  jawZone,
  lipsZone,
  smooth,
  wildHairZone,
  type Zone,
  zoneMap,
} from "./faceZones";
import { colorAt, fillGaps } from "./skinFill";
import { strandAt, strandsOf } from "./strands";

/** A square picture, four bytes to a pixel, from the upper left corner. */
export interface Pixels {
  size: number;
  data: Uint8ClampedArray;
}
type Color = [r: number, g: number, b: number];

export interface PaintJob {
  features: PlayerFeatures;
  /** The photographed man has a beard, which has to go before another can be painted. */
  bearded: boolean;
  /** What his hair looks like, "#rrggbb", for whatever has no color of its own. */
  hairColor: string;
  /** The skin is multiplied by this later, and hair should not be. */
  tint: number;
}

/** Fine enough for the shading of a cheek, and quick to fill. */
const COARSE = 64;
/** Where the lowest head still has skin on the map; below are collars, eyes and mouths. */
const NECK = 0.44;
/** The iris on every map, as in the skin's shader. */
const IRIS = { x: 0.263, v: 0.068, radius: 0.0175 };

const luma = (r: number, g: number, b: number): number => 0.3 * r + 0.59 * g + 0.11 * b;
export const rgbOf = (color: string): Color => {
  const value = parseInt(color.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
/** The screen color that looks like `color` after a multiplication by `tint` in linear light. */
const beforeTint = (color: Color, tint: number): Color =>
  color.map((c) => Math.min(255, c * tint ** (-1 / 2.2))) as Color;

const eyeSocket = (x: number, v: number): boolean =>
  Math.abs(x - 0.07) < 0.055 && Math.abs(v - 0.72) < 0.03;
const nostrils = (x: number, v: number): boolean => x < 0.04 && v > 0.63 && v < 0.665;

/** The skin under all hair, small and soft. */
const skinUnder = ({ data, size }: Pixels, shaves: boolean): Float32Array => {
  const step = size / COARSE;
  const color = new Float32Array(COARSE * COARSE * 3);
  const weight = new Float32Array(COARSE * COARSE);
  for (let y = 0; y < COARSE; y++) {
    const v = 1 - (y + 0.5) / COARSE;
    if (v < NECK - 0.04) break;
    for (let x = 0; x < COARSE; x++) {
      const i = y * COARSE + x;
      const away = Math.abs((x + 0.5) / COARSE - 0.5);
      if (eyeSocket(away, v) || nostrils(away, v)) continue;
      if (Math.max(wildHairZone(away, v), earZone(away, v), browZone(away, v)) > 0.02) continue;
      if (lipsZone(away, v) > 0.02 || (shaves && jawZone(away, v) > 0.02)) continue;
      // Black is where no face is.
      let count = 0;
      for (let py = 0; py < step; py++)
        for (let px = 0; px < step; px++) {
          const at = ((y * step + py) * size + x * step + px) * 4;
          if (data[at] < 12) continue;
          count++;
          for (let k = 0; k < 3; k++) color[i * 3 + k] += data[at + k];
        }
      if (count < step * step) {
        for (let k = 0; k < 3; k++) color[i * 3 + k] = 0;
        continue;
      }
      for (let k = 0; k < 3; k++) color[i * 3 + k] /= count;
      weight[i] = 1;
    }
  }
  return fillGaps({ size: COARSE, color, weight });
};

/** How much darker or otherwise different from the skin around it a pixel is, 0 to 1. */
const hairiness = (pixel: Color, skin: Color): number => {
  const off = Math.hypot(pixel[0] - skin[0], pixel[1] - skin[1], pixel[2] - skin[2]);
  return smooth(0.2, 0.46, off / (luma(...skin) + 12));
};

/** Whether anything on the face's picture changes. Sizes other than the brows only move the skin. */
export const needsPaint = ({ beard, hair, brows, ...f }: PlayerFeatures): boolean =>
  Boolean(beard || hair || brows || f.hairColor || f.beardColor || f.browColor || f.eyeColor);

/** Paints somebody's choices onto a copy of the photograph of a face. */
export const paintFace = (photo: Pixels, job: PaintJob): Pixels => {
  const { size, data } = photo;
  const { features, bearded, tint } = job;
  const { beard, hair, brows = 0 } = features;
  const out = new Uint8ClampedArray(data);
  const shaves = Boolean(beard) && bearded;
  const under = skinUnder(photo, bearded);
  const chosen = (color: string | undefined) =>
    color === undefined ? undefined : beforeTint(rgbOf(color), tint);
  const hairColor = chosen(features.hairColor);
  const ownHair = beforeTint(rgbOf(job.hairColor), tint);
  const beardColor = chosen(features.beardColor) ?? hairColor ?? ownHair;
  const browColor = chosen(features.browColor) ?? hairColor?.map((c) => c * 0.75);
  const dyesBeard = Boolean(features.beardColor ?? features.hairColor) && bearded && !beard;
  const grows = beard && BEARDS[beard];
  const straight = strandsOf("straight");
  const curls = strandsOf("curly");
  const scalp = hair === "curly" || hair === "dreadlocks" ? curls : straight;
  /** How dense the hair on the scalp looks from outside. */
  const cover = hair === "shaved" ? 0.1 : hair === "buzz" ? 0.72 : 1;

  const skin: Color = [0, 0, 0];
  const pixel: Color = [0, 0, 0];
  const mix = (color: ArrayLike<number>, share: number, light = 1) => {
    for (let k = 0; k < 3; k++) pixel[k] += (color[k] * light - pixel[k]) * share;
  };

  /** The average hair, to keep the lighter and darker strands of a dyed head. */
  const average = (zone: (x: number, v: number) => number): number => {
    let [sum, count] = [0, 0.001];
    for (let y = 0; y < size * (1 - NECK); y += 7)
      for (let x = 0; x < size; x += 7) {
        const at = (y * size + x) * 4;
        if (data[at] + data[at + 1] < 12) continue;
        const share = zone(Math.abs((x + 0.5) / size - 0.5), 1 - (y + 0.5) / size);
        if (share < 0.5) continue;
        const [r, g, b] = data.subarray(at, at + 3);
        colorAt(under, COARSE, (x + 0.5) / size, (y + 0.5) / size, skin);
        const amount = hairiness([r, g, b], skin);
        sum += luma(r, g, b) * amount;
        count += amount;
      }
    return Math.max(6, sum / count);
  };
  const dye = (color: ArrayLike<number>, share: number, usual: number) => {
    const light = Math.min(1.12, Math.max(0.35, 0.3 + (0.6 * luma(...pixel)) / usual));
    mix(color, share * hairiness(pixel, skin), light);
  };
  const usualHair = hairColor && !hair ? average(hairZone) : 1;
  const usualBeard = dyesBeard ? average(jawZone) : 1;
  const thicker = 1 + 0.6 * Math.max(0, brows) + 0.5 * Math.min(0, brows);
  const source: Color = [0, 0, 0];
  const behind: Color = [0, 0, 0];
  const forehead: Color = [0, 0, 0];
  colorAt(under, COARSE, 0.5 + 0.06, 1 - 0.82, forehead);

  const on = (active: unknown, zone: Zone) => (active ? zoneMap(zone, size) : null);
  const wilds = on(hair || hairColor, wildHairZone);
  const ears = on(hair || hairColor, earZone);
  const jaws = on(beard || dyesBeard, jawZone);
  const browed = on(brows || browColor, browZone);
  const growths = grows ? zoneMap(grows, size) : null;
  const roots = on(hair, hairZone);
  const half = size / 2;

  for (let y = 0; y < Math.ceil(size * (1 - NECK + 0.05)); y++) {
    const v = 1 - (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const place = y * half + (x < half ? x : size - 1 - x);
      const wild = wilds ? wilds[place] / 255 : 0;
      const ear = ears ? ears[place] / 255 : 0;
      const jaw = jaws ? jaws[place] / 255 : 0;
      const brow = browed ? browed[place] / 255 : 0;
      const growth = growths ? growths[place] / 255 : 0;
      if (wild + ear + jaw + brow + growth === 0) continue;
      const at = (y * size + x) * 4;
      const u = (x + 0.5) / size;
      for (let k = 0; k < 3; k++) pixel[k] = data[at + k];
      colorAt(under, COARSE, u, 1 - v, skin);

      // The scalp is as pale as the forehead, whatever the sun did to the neck.
      const inland = 0.75 * smooth(0.5, 0.64, v) * wild;
      for (let k = 0; k < 3; k++) skin[k] += (forehead[k] - skin[k]) * inland;

      if (wild > 0) {
        if (hair) {
          mix(skin, wild);
          const strand = strandAt(scalp, u * 5, v * 5);
          const root = (roots![place] / 255) * cover;
          const share = smooth(1 - root - 0.3, 1 - root + 0.3, 0.12 + 0.88 * strand) * Math.min(1, root * 4); // prettier-ignore
          mix(hairColor ?? ownHair, share * (hair === "shaved" ? 0.5 : 0.94), 0.55 + 0.6 * strand);
        } else dye(hairColor!, wild, usualHair);
      }
      if (ear > 0) {
        // Long hair in the photograph covers the ear; a shadow inside it stays.
        const covered = ear * smooth(0.45, 0.85, hairiness(pixel, skin));
        if (hair) mix(skin, covered, 0.9);
        else dye(hairColor!, covered, usualHair);
      }
      if (jaw > 0) {
        if (shaves) mix(skin, jaw);
        // Whoever hasn't got a beard may still have a shadow of one.
        else if (beard)
          mix(skin, jaw * 0.7 * smooth(0.03, 0.2, 1 - luma(...pixel) / luma(...skin)));
        else dye(beardColor, jaw, usualBeard);
      }
      if (growth > 0) {
        // A few days' growth is a shadow with short dots in it; more of it is hairs.
        const short = beard === "stubble";
        const strand = short ? strandAt(curls, u * 13, v * 13) : strandAt(straight, u * 7, v * 6);
        const share = short
          ? 0.55 * growth + 0.6 * growth * strand
          : Math.max(0.8 * growth ** 3, smooth(0.65 - growth, 1.3 - growth, 0.1 + 0.9 * strand));
        mix(beardColor, share * Math.min(1, growth * 3) * 0.93, 0.6 + 0.55 * strand);
      }
      if (brow > 0) {
        const line = browLine(Math.abs(u - 0.5));
        const from = line + (v - line) / thicker;
        const row = Math.min(size - 1, Math.floor((1 - from) * size));
        colorAt(under, COARSE, u, 1 - from, behind);
        for (let k = 0; k < 3; k++) source[k] = data[(row * size + x) * 4 + k];
        const dark = hairiness(source, behind);
        const plucked = 1 + 0.9 * Math.min(0, brows);
        const thin = 1 - (1 - plucked) * 0.5;
        if (brows)
          for (let k = 0; k < 3; k++) {
            const worn = (skin[k] * source[k]) / Math.max(1, behind[k]);
            pixel[k] += (skin[k] + (worn - skin[k]) * thin - pixel[k]) * brow;
          }
        if (browColor) mix(browColor, brow * dark * 0.85, 0.6 + (0.5 * luma(...source)) / luma(...behind)); // prettier-ignore
      }
      for (let k = 0; k < 3; k++) out[at + k] = pixel[k];
    }
  }
  if (features.eyeColor) paintEyes(out, size, beforeTint(rgbOf(features.eyeColor), 1));
  return { size, data: out };
};

/** Colors the iris and keeps its rays, its dark rim and the pupil. */
const paintEyes = (data: Uint8ClampedArray, size: number, color: Color): void => {
  const reach = Math.ceil(IRIS.radius * 1.15 * size);
  const [cx, cy] = [IRIS.x * size, (1 - IRIS.v) * size];
  for (let y = Math.floor(cy - reach); y <= cy + reach; y++)
    for (let x = Math.floor(cx - reach); x <= cx + reach; x++) {
      const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / (IRIS.radius * size);
      const share = (1 - smooth(0.9, 1.08, r)) * smooth(0.3, 0.42, r);
      if (share <= 0) continue;
      const at = (y * size + x) * 4;
      // The upper half holds the photographer's lamps, so the rays come from below.
      const clean = (Math.floor(cy + Math.abs(y - cy)) * size + x) * 4;
      const light = luma(data[clean], data[clean + 1], data[clean + 2]);
      const rays = Math.min(1.5, Math.max(0.5, 0.55 + light / 150));
      for (let k = 0; k < 3; k++) data[at + k] += (color[k] * rays - data[at + k]) * share;
    }
};

/** Takes the bumps of hair out of a normal map where hair was painted over or shaved off. */
export const smoothNormals = (bumps: Pixels, { features, bearded }: PaintJob): Pixels => {
  const { size } = bumps;
  const data = new Uint8ClampedArray(bumps.data);
  const flat = [128, 128, 255];
  const wilds = features.hair ? zoneMap(wildHairZone, size) : null;
  const jaws = features.beard && bearded ? zoneMap(jawZone, size) : null;
  const half = size / 2;
  for (let y = 0; y < size * (1 - NECK); y++)
    for (let x = 0; x < size; x++) {
      const place = y * half + (x < half ? x : size - 1 - x);
      const share = Math.max(wilds ? wilds[place] : 0, jaws ? 0.75 * jaws[place] : 0) / 255;
      if (share === 0) continue;
      const at = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) data[at + k] += (flat[k] - data[at + k]) * share;
    }
  return { size, data };
};
