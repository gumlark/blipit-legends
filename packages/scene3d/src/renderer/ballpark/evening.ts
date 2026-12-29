import { Color, Vector3 } from "three";

import { type Atmosphere, ATMOSPHERES } from "./sky";

/**
 * The light of a game that starts at sunset, by how much of it has been played. It is worked out
 * from the moment on screen alone, so a reopened game and a replay have the light of that moment.
 */

/** Half innings from the first pitch: the sun is gone, and it is as dark as at a night game. */
const SUNDOWN = 8;
export const NIGHTFALL = 13;
/** The lamps warm up in the second inning, before the shadow of the stands reaches the plate. */
const LAMPS_ON = 2;
const LAMPS_FULL = 4;
/** By then the lamps cast all of their shadows. */
const SHADOWS = 10.5;
/** Of the power they have at night, what the lamps give the field at sundown. */
const AT_SUNDOWN = 0.62;

const { sunset: FIRST_PITCH, night: NIGHT } = ATMOSPHERES;

const LAMPS = { sun: NIGHT.sun, sunColor: NIGHT.sunColor, sunPower: NIGHT.sunPower * AT_SUNDOWN };

/** Just after sundown: the sky still glows, and what lights the field is mostly the lamps. */
const DUSK: Atmosphere = {
  ...FIRST_PITCH,
  ...LAMPS,
  zenith: "#27488a",
  horizon: "#77769c",
  glow: "#b06a4c",
  cloud: "#6c668c",
  ground: "#40443a",
  skyLight: "#8c9cc8",
  bounceColor: "#cfb8a4",
  bounce: 1.05,
  environment: 1.5,
  fogColor: "#5a5a74",
  fogDensity: 0.0011,
  floodlights: 1,
  banks: 0.7,
  stands: 0.85,
  night: 0.3,
  photoTint: "#8a90c0",
};
const LATE: Atmosphere = { ...NIGHT, west: FIRST_PITCH.sun, photoTint: "#181c30" };

/** What the park is photographed in, each once, to light everything with. */
export const EVENING: readonly Atmosphere[] = [FIRST_PITCH, DUSK, LATE];

const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const mixColor = (a: string, b: string, share: number): string =>
  `#${new Color(a).lerp(new Color(b), share).getHexString()}`;

/** Somewhere between two lights. */
export const between = (a: Atmosphere, b: Atmosphere, share: number): Atmosphere => {
  const mixed = Object.entries(a).map(([key, from]) => {
    const to = b[key as keyof Atmosphere];
    if (typeof from === "number") return [key, mix(from, to as number, share)];
    if (typeof from === "string") return [key, mixColor(from, to as string, share)];
    return [
      key,
      from
        .clone()
        .lerp(to as Vector3, share)
        .normalize(),
    ];
  });
  return Object.fromEntries(mixed) as Atmosphere;
};

export interface EveningLight {
  atmosphere: Atmosphere;
  /** The two pictures of the park in `EVENING` that light everything, and how much of the second. */
  from: number;
  share: number;
}

/** The sun as it goes down behind the stands on the third-base side. */
const SETTING = { sun: new Vector3(-0.9, 0.2, 0.23).normalize(), sunColor: "#ff9d62" };

/** `played` is in half innings, with each out as a third of one. */
export const eveningAt = (played: number): EveningLight => {
  if (played < SUNDOWN) {
    const share = clamp01(played / SUNDOWN);
    const on = clamp01((played - LAMPS_ON) / (LAMPS_FULL - LAMPS_ON));
    const lamps = on * share;
    const sun = between(FIRST_PITCH, { ...FIRST_PITCH, ...SETTING }, share);
    return {
      atmosphere: {
        ...between(FIRST_PITCH, DUSK, share),
        sun: sun.sun,
        sunColor: sun.sunColor,
        // It loses little at first and then goes quickly.
        sunPower: FIRST_PITCH.sunPower * (1 - share ** 2),
        floodlights: on,
        banks: DUSK.banks * lamps,
        haze: LAMPS.sunPower * lamps,
      },
      from: 0,
      share,
    };
  }
  const share = clamp01((played - SUNDOWN) / (NIGHTFALL - SUNDOWN));
  const now = between(DUSK, LATE, share);
  const shadows = clamp01((played - SUNDOWN) / (SHADOWS - SUNDOWN));
  return {
    atmosphere: { ...now, sunPower: now.sunPower * shadows, haze: now.sunPower * (1 - shadows) },
    from: 1,
    share,
  };
};
