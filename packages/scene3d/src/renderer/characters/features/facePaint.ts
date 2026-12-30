import type { PlayerFeatures } from "@blipit/league";

import { browAt, type BrowLine, type Brows, BROWS_WITHIN, browsOf, browZone } from "./brows";
import {
  BEARDS,
  besideBeard,
  deepHairZone,
  earZone,
  hairZone,
  jawZone,
  lipsZone,
  LOCKS,
  napeZone,
  overEarZone,
  razorZone,
  shavedZone,
  smooth,
  type Zone,
  zoneMap,
} from "./faceZones";
import { type Sideburn, sideburnOf, takesAfterHead } from "./sideburn";
import { colorAt, fillGaps } from "./skinFill";
import { lotsOf, softStrandAt, strandAt, strandsOf } from "./strands";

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
  /** Where his eyebrows are. Without them, they stay as they are. */
  brows?: Brows;
  /** A man without any hair on his head or chin, whose skin shows where hair is taken off. */
  bald?: Pixels;
  /** What his hair looks like, "#rrggbb", for whatever has no color of its own. */
  hairColor: string;
  /** The skin is multiplied by this later, and hair should not be. */
  tint: number;
}

/** Somebody's hair in the photograph: its color, how light it is, and whether it is like skin. */
interface Usual {
  color: Color;
  light: number;
  pale: number;
  /** There is hardly any. */
  isBald: boolean;
  /** The share of the zone that has hair. */
  much: number;
}

/** Fine enough for the shading of a cheek, and quick to fill. */
const COARSE = 64;
/** Where the lowest head still has skin on the map; below are collars, eyes and mouths. */
const NECK = 0.44;
/** Whose picture is used for bare skin. */
export const BALD_FACE = "business-male-04";
const BALD_BROWS = browsOf(BALD_FACE);
/** No collar in a photograph reaches further up. */
const NAPE_END = 0.57;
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

/** From where on the map holds locks, to the right of the eyeball and the inside of the mouth. */
const besideMouth = (v: number): number => (v > 0.2 ? 0.115 : v > 0.17 ? 0.215 : LOCKS.beside);
const hasLocks = ({ size, data }: Pixels): boolean => {
  const at = (Math.floor(size * 0.85) * size + Math.floor(size * 0.85)) * 4;
  return luma(data[at], data[at + 1], data[at + 2]) > 4;
};
const eyeSocket = (x: number, v: number): boolean =>
  Math.abs(x - 0.07) < 0.055 && Math.abs(v - 0.72) < 0.03;
const nostrils = (x: number, v: number): boolean => x < 0.04 && v > 0.63 && v < 0.665;

/** The brow at this place, whichever side of the face it is on. */
const browOver = (brows: Brows, u: number, v: number): BrowLine | null =>
  v > BROWS_WITHIN.low && v < BROWS_WITHIN.high && Math.abs(u - 0.5) < BROWS_WITHIN.across
    ? brows[u < 0.5 ? 0 : 1]
    : null;

/** The hairs of a brow stand up beside the nose and lie flat toward the temple. */
const browHairAt = (tile: Float32Array, away: number, up: number): number => {
  const lean = 1.1 - 1.2 * smooth(0.02, 0.09, away);
  const [across, along] = [Math.sin(lean), Math.cos(lean)];
  const [u, v] = [3 * (up * along - away * across), 3 * (away * along + up * across)];
  return softStrandAt(tile, u, v);
};

/** The skin under all hair, small and soft. */
const skinUnder = ({ data, size }: Pixels, shaves: boolean, brows?: Brows): Float32Array => {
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
      if (Math.max(shavedZone(away, v), earZone(away, v), lipsZone(away, v)) > 0.02) continue;
      if (shaves && razorZone(away, v) > 0.02) continue;
      const line = brows && browOver(brows, (x + 0.5) / COARSE, v);
      if (line && browZone(line, away, v) > 0.02) continue;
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

/** Every square of the map, small and soft, whatever is on it. */
const averages = ({ data, size }: Pixels): Float32Array => {
  const step = size / COARSE;
  const color = new Float32Array(COARSE * COARSE * 3);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let k = 0; k < 3; k++)
        color[(Math.floor(y / step) * COARSE + Math.floor(x / step)) * 3 + k] +=
          data[(y * size + x) * 4 + k] / step ** 2;
  return color;
};
/** The bald man's skin and how it looks from afar, once for each size of his picture. */
const baldSkin = new WeakMap<Pixels, { under: Float32Array; around: Float32Array }>();
const skinOf = (bald: Pixels) => {
  const known = baldSkin.get(bald);
  if (known) return known;
  const skin = { under: skinUnder(bald, true, BALD_BROWS), around: averages(bald) };
  baldSkin.set(bald, skin);
  return skin;
};

/** How much darker or otherwise different from the skin around it a pixel is, 0 to 1. */
const hairiness = (pixel: Color, skin: Color): number => {
  const off = Math.hypot(pixel[0] - skin[0], pixel[1] - skin[1], pixel[2] - skin[2]);
  return smooth(0.2, 0.46, off / (luma(...skin) + 12));
};

/** How much darker than skin a pixel is, 0 to 1. */
const darkness = (pixel: Color, skin: Color): number =>
  Math.max(0, 1 - luma(...pixel) / Math.max(1, luma(...skin)));
/** How dark somebody's eyebrows are: blond ones hardly differ from skin. */
const browStrength = ({ size, data }: Pixels, under: Float32Array, brows: Brows): number => {
  const [spot, skin]: [[number, number], Color] = [
    [0, 0],
    [0, 0, 0],
  ];
  let [sum, count] = [0, 0];
  brows.forEach((line, side) => {
    for (let away = 0.03; away < 0.1; away += 0.002) {
      const u = side ? 0.5 + away : 0.5 - away;
      const v = 1 - browAt(line, away, spot)[0];
      const at = (Math.floor(v * size) * size + Math.floor(u * size)) * 4;
      sum += darkness([data[at], data[at + 1], data[at + 2]], colorAt(under, COARSE, u, v, skin));
      count++;
    }
  });
  return Math.max(0.05, sum / count);
};

const collarZone: Zone = (x, v) =>
  Math.max(napeZone(x, v), smooth(0.29, 0.35, x) * (1 - smooth(NAPE_END - 0.01, NAPE_END, v)));
/** How far up the photograph has something else than skin below the skin of the nape. */
const collarsIn = ({ size, data }: Pixels, under: Float32Array): Float32Array => {
  const [ends, skin, pixel]: [Float32Array, Color, Color] = [
    new Float32Array(size),
    [0, 0, 0],
    [0, 0, 0],
  ];
  const run = size / 64;
  for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size;
    if (Math.abs(u - 0.5) < 0.3) continue;
    let bare = 0;
    for (let y = Math.floor(size * (1 - NECK)); y > size * (1 - NAPE_END) && bare < run; y--) {
      for (let k = 0; k < 3; k++) pixel[k] = data[(y * size + x) * 4 + k];
      colorAt(under, COARSE, u, (y + 0.5) / size, skin);
      bare = hairiness(pixel, skin) < 0.5 ? bare + 1 : 0;
      if (bare >= run) ends[x] = 1 - (y + run) / size;
    }
  }
  // The edge is ragged, and the skin over it shouldn't be.
  const near = Math.round(size * 0.04);
  return ends.map((_, x) => Math.max(...ends.subarray(Math.max(0, x - near), x + near + 1)));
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
  const under = skinUnder(photo, bearded, job.brows);
  const bald = job.bald?.size === size ? job.bald : undefined;
  const bare = bald && skinOf(bald);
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
  const lots = lotsOf("straight");
  const scalp = hair === "curly" || hair === "dreadlocks" ? curls : straight;
  /** How dense the hair on the scalp looks from outside. */
  const cover = hair === "shaved" ? 0.1 : hair === "buzz" ? 0.72 : 1;

  const skin: Color = [0, 0, 0];
  const pixel: Color = [0, 0, 0];
  const mix = (color: ArrayLike<number>, share: number, light = 1) => {
    for (let k = 0; k < 3; k++) pixel[k] += (color[k] * light - pixel[k]) * share;
  };

  const near: Color = [0, 0, 0];
  const real: Color = [0, 0, 0];
  /**
   * Skin where there was hair: his own color, with the pores of the bald man. On the jaw, `shades`
   * says to take over its shadow and folds as well, which one soft color hasn't got.
   */
  const bareSkin = (u: number, v: number, at: number, shades: number): Color => {
    if (!bald || !bare) return skin;
    colorAt(bare.around, COARSE, u, 1 - v, near);
    if (shades) colorAt(bare.under, COARSE, u, 1 - v, behind);
    for (let k = 0; k < 3; k++) {
      const from = near[k] + (behind[k] - near[k]) * shades;
      real[k] = skin[k] * Math.min(1.35, Math.max(0.4, bald.data[at + k] / Math.max(8, from)));
    }
    return real;
  };

  /** What the hair in the photograph is like where nearly everybody has some. */
  const averageOf = (zone: Zone): Usual => {
    const sum: Color = [0, 0, 0];
    let [count, places] = [0.001, 0.001];
    for (let y = 0; y < size * (1 - NECK); y += 7)
      for (let x = 0; x < size; x += 7) {
        const at = (y * size + x) * 4;
        if (data[at] + data[at + 1] < 12) continue;
        const share = zone(Math.abs((x + 0.5) / size - 0.5), 1 - (y + 0.5) / size);
        if (share < 0.5) continue;
        const [r, g, b] = data.subarray(at, at + 3);
        colorAt(under, COARSE, (x + 0.5) / size, (y + 0.5) / size, skin);
        const amount = hairiness([r, g, b], skin);
        [r, g, b].forEach((value, k) => (sum[k] += value * amount));
        count += amount;
        places++;
      }
    const color = sum.map((value) => value / count) as Color;
    // Hair that is as light as skin can't be told from it, so it is where hair usually is.
    const isBald = count / places < 0.12;
    const pale = isBald ? 0 : smooth(90, 125, luma(...color));
    return { color, light: Math.max(6, luma(...color)), pale, isBald, much: count / places };
  };
  /**
   * How much of a pixel is hair: how far it is on the way from the skin around it to his hair.
   * Being darker than the skin isn't enough, because dark skin has shadows as well. Where most
   * people have none, at the ears and down the neck, it takes more, so `sure` is 0 there. Pale hair looks like skin, and is
   * taken for hair by as much as it is `deep` inside the hairline.
   */
  const hairIn = ({ color: hair, pale }: Usual, sure: number, deep: number): number => {
    let [along, whole] = [0, 0];
    for (let k = 0; k < 3; k++) {
      along += (pixel[k] - skin[k]) * (hair[k] - skin[k]);
      whole += (hair[k] - skin[k]) ** 2;
    }
    const least = 0.7 - 0.4 * sure;
    return Math.max(smooth(least, least + 0.35, along / Math.max(whole, 1)), pale * deep ** 4);
  };
  const dye = (color: ArrayLike<number>, share: number, usual: Usual, sure = 1, deep = sure) => {
    const light = Math.min(1.12, Math.max(0.35, 0.3 + (0.6 * luma(...pixel)) / usual.light));
    mix(color, share * hairIn(usual, sure, deep), light);
  };
  const usualHair = averageOf(hairZone);
  const usualBeard = averageOf(jawZone);
  const longOverEars = averageOf(earZone).much > 0.4;
  const thicker = 1 + 0.4 * Math.max(0, brows) + 0.5 * Math.min(0, brows);
  /** Fuller brows are darker as well, and plucked ones lighter. */
  const dense = 1 + (brows > 0 ? 0.2 : 0.45) * brows;
  const spot: [number, number] = [0, 0];
  const source: Color = [0, 0, 0];
  const behind: Color = [0, 0, 0];
  const forehead: Color = [0, 0, 0];
  const blend: Color = [0, 0, 0];
  colorAt(under, COARSE, 0.5 + 0.06, 1 - 0.82, forehead);

  const on = (active: unknown, zone: Zone) => (active ? zoneMap(zone, size) : null);
  const wilds = on(hair || hairColor, hair && bearded && !beard ? besideBeard : shavedZone);
  const ears = on(hair || hairColor, earZone);
  const jaws = on(beard || dyesBeard, shaves ? razorZone : jawZone);
  const growths = grows ? zoneMap(grows, size) : null;
  const napes = on(hairColor && !hair, napeZone);
  const roots = on(hair || hairColor, hairZone);
  const half = size / 2;
  const shaping = brows || browColor ? job.brows : undefined;
  const usualBrow = shaping ? browStrength(photo, under, shaping) : 1;
  /** Up to where the photograph of the back of the neck shows a collar or nothing, by column. */
  const collars = napes && collarsIn(photo, under);
  /** Looked up once everything above the beard is painted. */
  let sideburn: Sideburn | null = null;

  for (let y = 0; y < Math.ceil(size * (1 - NECK + 0.1)); y++) {
    const v = 1 - (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const place = y * half + (x < half ? x : size - 1 - x);
      const wild = wilds ? wilds[place] / 255 : 0;
      // The ears of the model are a little smaller than the photographed ones.
      const ear = ears ? (ears[place] / 255) * (1 - (hair ? roots![place] / 255 : 0)) : 0;
      const jaw = jaws ? jaws[place] / 255 : 0;
      const growth = growths ? growths[place] / 255 : 0;
      const u = (x + 0.5) / size;
      const line = shaping ? browOver(shaping, u, v) : null;
      const brow = line ? browZone(line, Math.abs(u - 0.5), v, thicker) : 0;
      if (wild + ear + jaw + brow + growth === 0) continue;
      const at = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) pixel[k] = data[at + k];
      colorAt(under, COARSE, u, 1 - v, skin);

      // The scalp is as pale as the forehead, whatever the sun did to the neck.
      const inland = hair ? (0.75 * smooth(0.5, 0.64, v) * roots![place]) / 255 : 0;
      for (let k = 0; k < 3; k++) skin[k] += (forehead[k] - skin[k]) * inland;

      if (wild > 0) {
        if (hair) {
          mix(bareSkin(u, v, at, 0), wild);
          const strand = strandAt(scalp, u * 5, v * 5);
          const root = (roots![place] / 255) * cover;
          const single = smooth(1 - root - 0.3, 1 - root + 0.3, 0.12 + 0.88 * strand);
          // Real hair is far too fine to see bright skin between two of them.
          const share = Math.max(single * Math.min(1, root * 4), hair === "shaved" ? 0 : root ** 2);
          mix(hairColor ?? ownHair, share * (hair === "shaved" ? 0.5 : 0.94), 0.55 + 0.6 * strand);
        } else {
          const nape = Math.max(
            napes![place] / 255,
            // Beside the ears that is his own hair, and no collar.
            smooth(0.31, 0.36, Math.abs(u - 0.5)) *
              (1 - smooth(collars![x] + 0.02, collars![x] + 0.045, v)),
          );
          mix(bareSkin(u, v, at, 0), nape);
          const sure = Math.max(roots![place] / 255, 0.85 * smooth(0.53, 0.58, v));
          const deep = Math.max(
            deepHairZone(Math.abs(u - 0.5), v),
            sure * smooth(0.26, 0.3, Math.abs(u - 0.5)),
          );
          dye(hairColor!, wild * (1 - nape), usualHair, sure, deep);
        }
      }
      if (ear > 0) {
        // Long hair in the photograph covers the ear; a shadow inside it stays.
        if (hair) mix(skin, ear * smooth(0.45, 0.85, hairiness(pixel, skin)), 0.9);
        else if (!usualHair.isBald) {
          const over = longOverEars ? 1 : overEarZone(Math.abs(u - 0.5), v);
          dye(hairColor!, ear * over, usualHair, longOverEars ? 0.6 : 0.1);
        }
      }
      if (jaw > 0) {
        if (shaves) mix(bareSkin(u, v, at, 1), jaw);
        // Whoever hasn't got a beard may still have a shadow of one.
        else if (beard)
          mix(skin, jaw * 0.7 * smooth(0.03, 0.2, 1 - luma(...pixel) / luma(...skin)));
        // Cheeks are as pale as a pale beard, so only what stands out from them is one.
        else {
          const head = takesAfterHead(Math.abs(u - 0.5), v, softStrandAt(lots, u * 5, v * 4));
          if (head > 0 && hairColor) dye(hairColor, jaw * head, usualBeard, 1, 0);
          dye(beardColor, jaw * (1 - head), usualBeard, 1, 0);
        }
      }
      if (growth > 0) {
        // A few days' growth is a shadow with short dots in it; more of it is hairs.
        const short = beard === "stubble";
        const strand = short ? strandAt(curls, u * 13, v * 13) : strandAt(straight, u * 7, v * 6);
        const share = short
          ? 0.55 * growth + 0.6 * growth * strand
          : Math.max(growth ** 3, smooth(0.65 - growth, 1.3 - growth, 0.1 + 0.9 * strand));
        // No skin shines through between grown hairs.
        const most = short ? 0.93 : 0.985;
        const light = 0.6 + (short ? 0.55 : 0.3) * strand;
        const whole = share * Math.min(1, growth * 3) * most;
        const own = softStrandAt(lots, u * 5 + 0.37, v * 4 + 0.61);
        const head = takesAfterHead(Math.abs(u - 0.5), v, own);
        if (head > 0) {
          sideburn ??= sideburnOf({ size, data: out }, photo, hair);
          // The head's color was seen from outside, with its shadows, so it needs few more.
          for (let k = 0; k < 3; k++)
            blend[k] =
              beardColor[k] * light * (1 - head) + sideburn.color[k] * (light + 0.2) * head;
          // Stubble is thin, but a sideburn isn't. A shaved one leaves the skin as it is.
          const most = Math.max(whole, short ? 0.8 * head * Math.min(1, growth * 2.5) : 0);
          mix(blend, most * (1 - head * sideburn.bare));
        } else mix(beardColor, whole, light);
      }
      if (brow > 0) {
        // Every hair moves away from the middle of the brow, or toward it, and its skin stays.
        const [middle, half] = browAt(line!, Math.abs(u - 0.5), spot);
        const moved = (v - middle) / thicker;
        // Past the brow there is only skin; further down are the lids.
        const from = middle + Math.max(-1.7 * half, Math.min(1.7 * half, moved));
        const row = Math.min(size - 1, Math.max(0, Math.floor((1 - from) * size)));
        colorAt(under, COARSE, u, 1 - from, behind);
        for (let k = 0; k < 3; k++) source[k] = data[(row * size + x) * 4 + k];
        const strand = browHairAt(straight, Math.abs(u - 0.5), v - middle);
        if (brows)
          for (let k = 0; k < 3; k++) {
            // A brow that is stretched gets blurred, so single hairs are drawn into it.
            const hairs = dense * (1 + Math.max(0, brows) * (0.9 * strand - 0.4));
            const worn = Math.min(1.1, source[k] / Math.max(1, behind[k])) ** hairs;
            pixel[k] += (skin[k] * worn - pixel[k]) * brow;
          }
        if (browColor) {
          const within = 1 - smooth(1, 1.5, Math.abs(moved) / half);
          // As thick and as soft at the edges as the photographed brow is at this place.
          const dark = Math.min(1, (0.85 * darkness(source, behind)) / usualBrow) * within;
          mix(browColor, brow * dark * (0.65 + 0.33 * strand), 0.6 + 0.5 * strand);
        }
      }
      for (let k = 0; k < 3; k++) out[at + k] = pixel[k];
    }
  }
  // Long locks have a part of the map of their own. The front of the neck is there for others.
  if (hairColor && !hair && hasLocks(photo)) {
    for (let y = Math.ceil(size * (1 - LOCKS.below)); y < size; y++)
      for (let x = Math.ceil(size * besideMouth(1 - y / size)); x < size; x++) {
        const at = (y * size + x) * 4;
        const light = luma(data[at], data[at + 1], data[at + 2]);
        const shade = Math.min(1.12, 0.3 + (0.6 * light) / usualHair.light);
        for (let k = 0; k < 3; k++) out[at + k] = hairColor[k] * shade;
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

/**
 * Takes the bumps of hair out of a normal map where hair was painted over or shaved off. There,
 * `bald` shows how skin is, with its pores and folds; without it, it gets smooth.
 */
export const smoothNormals = (
  bumps: Pixels,
  { features, bearded }: PaintJob,
  bald?: Pixels,
): Pixels => {
  const { size } = bumps;
  const data = new Uint8ClampedArray(bumps.data);
  const bare = bald?.size === size ? bald.data : null;
  const flat = [128, 128, 255];
  const bared = features.hair ? (bearded && !features.beard ? besideBeard : shavedZone) : collarZone; // prettier-ignore
  const wilds = features.hair || features.hairColor ? zoneMap(bared, size) : null;
  const jaws = features.beard && bearded ? zoneMap(razorZone, size) : null;
  const half = size / 2;
  for (let y = 0; y < size * (1 - NECK + 0.1); y++)
    for (let x = 0; x < size; x++) {
      const place = y * half + (x < half ? x : size - 1 - x);
      const [wild, jaw] = [wilds ? wilds[place] : 0, jaws ? jaws[place] : 0];
      const share = Math.max(wild, bare ? jaw : 0.75 * jaw) / 255;
      if (share === 0) continue;
      const at = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) data[at + k] += ((bare ? bare[at + k] : flat[k]) - data[at + k]) * share; // prettier-ignore
    }
  return { size, data };
};
