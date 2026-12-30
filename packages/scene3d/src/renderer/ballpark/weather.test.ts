import { Color } from "three";
import { describe, expect, it } from "vitest";

import type { ParkWeather } from "../types";
import { eveningAt } from "./evening";
import { type Atmosphere, ATMOSPHERES } from "./sky";
import { weathered } from "./weather";

const MILD: ParkWeather = { temperatureF: 70, windMph: 6, windTowardDeg: 0 };
const HOT = { ...MILD, temperatureF: 96 };
const COLD = { ...MILD, temperatureF: 46 };
const DAMP = { ...MILD, wetness: 0.75 };
const TIMES = [ATMOSPHERES.day, ATMOSPHERES.sunset, ATMOSPHERES.night];

const blueness = (color: string): number => {
  const { r, g, b } = new Color(color);
  return b / (r + g + b);
};
/** What the picture shows of an atmosphere: every number and colour. */
const shown = ({ sun: _, west: __, ...rest }: Atmosphere) => rest;

describe("weathered", () => {
  it("leaves a mild, dry game and one without weather exactly as they were", () => {
    for (const time of TIMES) {
      expect(weathered(time, null)).toBe(time);
      expect(weathered(time, MILD)).toBe(time);
      expect(weathered(time, { ...MILD, windMph: 20 })).toBe(time);
    }
  });

  it("gives the same weather the same light every time", () => {
    for (const time of TIMES)
      for (const weather of [HOT, COLD, DAMP])
        expect(weathered(time, weather)).toEqual(weathered(time, { ...weather }));
  });

  it("has more cloud, less sun and less blue over a damp field, by how damp it is", () => {
    const [light, heavy] = [0.25, 0.75].map((wetness) =>
      weathered(ATMOSPHERES.day, { ...MILD, wetness }),
    ) as [Atmosphere, Atmosphere];
    for (const [less, more] of [
      [ATMOSPHERES.day, light],
      [light, heavy],
    ] as const) {
      expect(more.veil).toBeGreaterThan(less.veil);
      expect(more.cloudCover).toBeGreaterThan(less.cloudCover);
      expect(more.sunPower).toBeLessThan(less.sunPower);
      expect(blueness(more.zenith)).toBeLessThan(blueness(less.zenith));
    }
  });

  it("makes a hot day hazy and warm, and a cold one clear and blue", () => {
    const [hot, cold] = [HOT, COLD].map((w) => weathered(ATMOSPHERES.day, w)) as [
      Atmosphere,
      Atmosphere,
    ];
    expect(hot.fogDensity).toBeGreaterThan(ATMOSPHERES.day.fogDensity);
    expect(cold.fogDensity).toBeLessThan(ATMOSPHERES.day.fogDensity);
    expect(hot.murk).toBeGreaterThan(0);
    expect(cold.murk).toBe(0);
    expect(blueness(hot.sunColor)).toBeLessThan(blueness(cold.sunColor));
  });

  it("never dims the lamps", () => {
    const { sunPower, sunColor, environment, floodlights, banks } = ATMOSPHERES.night;
    for (const weather of [HOT, COLD, DAMP])
      expect(weathered(ATMOSPHERES.night, weather)).toMatchObject({
        ...{ sunPower, sunColor, environment, floodlights, banks },
      });
  });

  it("does not make the light of an evening jump from one out to the next", () => {
    for (const weather of [HOT, COLD, DAMP]) {
      let before = weathered(eveningAt(0).atmosphere, weather);
      for (let out = 1; out <= 60; out++) {
        const now = weathered(eveningAt(out / 3).atmosphere, weather);
        const change = now.sunPower + now.haze - before.sunPower - before.haze;
        expect(Math.abs(change)).toBeLessThan(0.75);
        before = now;
      }
    }
  });

  it("stays within what the sky and the light can show", () => {
    for (const time of TIMES)
      for (let temperatureF = 45; temperatureF <= 98; temperatureF++)
        for (const wetness of [undefined, 0.25, 0.75, 1]) {
          const now = weathered(time, { ...MILD, temperatureF, wetness });
          for (const value of Object.values(shown(now))) {
            if (typeof value === "string") expect(value).toMatch(/^#[0-9a-f]{6}$/);
            else expect(value).toBeGreaterThanOrEqual(0);
          }
          for (const share of [now.veil, now.murk, now.cloudCover])
            expect(share).toBeLessThanOrEqual(1);
        }
  });
});
