import type { GroundSpot, Weather } from "../contract";
import { clamp } from "../math";
import { isDirt } from "./environment";
import { validPark } from "./park";

/** Effective kinetic friction of a uniform on the playing surface. These tuning
 * values are separate from the leather ball's friction and restitution. */
export const slideFriction = (weather: Weather | undefined, at: GroundSpot): number => {
  const park = weather?.park && validPark(weather.park) ? weather.park : undefined;
  const water = weather?.wetness;
  const wet = water !== undefined && Number.isFinite(water) ? clamp(water, 0, 1) : 0;
  if (isDirt(at, park)) return 0.4 - 0.11 * wet;
  return park?.turf === "synthetic" ? 0.49 - 0.13 * wet : 0.45 - 0.22 * wet;
};
