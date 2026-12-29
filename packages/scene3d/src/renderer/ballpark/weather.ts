import { Color } from "three";

import type { ParkWeather } from "../types";
import type { Atmosphere } from "./sky";

/**
 * What the weather does to the light and the sky. It is worked out from the weather at the moment
 * on screen alone, so the weather may change during a game.
 */

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const toward = (from: string, to: string, share: number): string =>
  `#${new Color(from).lerp(new Color(to), share).getHexString()}`;

/** The same colour with less blue in it: what a sky looks like through cloud. */
const greyer = (color: string, share: number): string => {
  const { r, g, b } = new Color(color);
  const grey = r * 0.3 + g * 0.5 + b * 0.2;
  return toward(color, `#${new Color(grey, grey, grey).getHexString()}`, share);
};

/** Each from 0, not at all, to 1. A mild day is neither hot nor cold. */
export const feelOf = ({ temperatureF, wetness = 0 }: ParkWeather) => ({
  hot: clamp01((temperatureF - 76) / 18),
  cold: clamp01((64 - temperatureF) / 16),
  /** Rain fell before the game, and most of its clouds are still there. */
  cloudy: wetness > 0 ? clamp01(0.4 + wetness * 0.8) : 0,
});

/** By this much of the night the sun has set, and the lamps light the field. */
const SUNSET = 0.3;

/** `a` in this weather. A mild and dry day, or one without weather, leaves it as it is. */
export const weathered = (a: Atmosphere, weather: ParkWeather | null): Atmosphere => {
  const { hot, cold, cloudy } = weather ? feelOf(weather) : { hot: 0, cold: 0, cloudy: 0 };
  if (!hot && !cold && !cloudy) return a;
  // Clouds and heat change sunlight. The lamps are as bright as ever.
  const sunlit = clamp01(1 - a.night / SUNSET);
  const lit = (color: string, warm: string, cool: string, share: number): string =>
    toward(toward(color, warm, hot * share * sunlit), cool, cold * share * sunlit);
  const sky = (color: string): string => greyer(color, cloudy * 0.75);
  return {
    ...a,
    sunColor: greyer(lit(a.sunColor, "#ffe2b8", "#eaf0ff", 0.7), cloudy * 0.5 * sunlit),
    sunPower: a.sunPower * (1 - (cloudy * 0.6 + cold * 0.1) * sunlit),
    zenith: sky(lit(a.zenith, "#6f9cc8", "#174f9f", 0.45)),
    horizon: sky(lit(a.horizon, "#e2d9c4", "#a9cdf2", 0.6)),
    glow: greyer(a.glow, cloudy * 0.6),
    cloud: greyer(a.cloud, cloudy * 0.8),
    cloudCover: a.cloudCover + (0.95 - a.cloudCover) * cloudy * 0.6,
    skyLight: sky(a.skyLight),
    bounceColor: lit(a.bounceColor, "#d8bd94", "#c3c5c8", 0.5),
    // Cloud spreads the light it takes from the sun.
    environment: a.environment * (1 + 0.42 * cloudy * sunlit),
    fogColor: sky(lit(a.fogColor, "#d6cfbd", "#b6d2ec", 0.5)),
    // Hot air is thick, and cold air is clear.
    fogDensity: a.fogDensity * (1 + hot * 0.9 + cloudy * 0.6 - cold * 0.45),
    veil: cloudy,
    murk: clamp01(hot * 0.75 + cloudy * 0.3),
    photoTint: lit(a.photoTint, "#fff0d8", "#dbe8ff", 0.7),
  };
};
