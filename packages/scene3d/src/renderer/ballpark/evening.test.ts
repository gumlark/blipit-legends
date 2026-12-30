import { describe, expect, it } from "vitest";

import { between, EVENING, eveningAt, NIGHTFALL } from "./evening";
import { type Atmosphere, ATMOSPHERES } from "./sky";

/** Every moment at which the light can change, from the first pitch into extra innings. */
const MOMENTS = Array.from({ length: 24 * 3 }, (_, i) => i / 3);

const light = (played: number): Atmosphere => eveningAt(played).atmosphere;

/** Everything that lights the players. The sun counts as long as it casts the shadows. */
const onPlayers = ({ sunPower, haze }: Atmosphere): number => sunPower + haze;

describe("a game that starts at sunset", () => {
  it("starts in the light of a sunset, with the lamps off", () => {
    const { sun, west, ...sunset } = ATMOSPHERES.sunset;
    expect(light(0)).toMatchObject(sunset);
    expect(light(0).sun.distanceTo(sun)).toBeCloseTo(0);
    expect(light(0).west.distanceTo(west)).toBeCloseTo(0);
    expect(light(0).floodlights).toBe(0);
  });

  it("is a night game from the seventh-inning stretch on, extra innings included", () => {
    const { sun, sunPower, floodlights, banks, haze, night, environment } = ATMOSPHERES.night;
    const lit = { sunPower, floodlights, banks, haze, night, environment, photo: 0 };
    for (const played of [NIGHTFALL, 17, 30]) {
      expect(light(played)).toMatchObject(lit);
      expect(light(played).sun.distanceTo(sun)).toBeCloseTo(0);
    }
  });

  it("only gets darker, and never turns a lamp off again", () => {
    for (const played of MOMENTS.slice(1)) {
      const [before, now] = [light(played - 1 / 3), light(played)];
      expect(now.night).toBeGreaterThanOrEqual(before.night);
      expect(now.floodlights).toBeGreaterThanOrEqual(before.floodlights);
    }
  });

  it("has every lamp on before the sun is gone", () => {
    const sunStillUp = light(6);
    expect(sunStillUp.floodlights).toBe(1);
    expect(sunStillUp.sunPower).toBeGreaterThan(1);
  });

  it("never changes by much between two batters", () => {
    for (const played of MOMENTS.slice(1)) {
      const step = Math.abs(onPlayers(light(played)) - onPlayers(light(played - 1 / 3)));
      expect(step).toBeLessThan(0.6);
    }
  });

  it("turns the shadows from the sun's to the lamps' only while there are none", () => {
    for (const played of MOMENTS.slice(1)) {
      const [before, now] = [light(played - 1 / 3), light(played)];
      if (before.sun.angleTo(now.sun) > 0.1) expect(now.sunPower).toBeLessThan(0.1);
    }
  });

  it("always gives the players enough light", () => {
    for (const played of MOMENTS) expect(onPlayers(light(played))).toBeGreaterThan(3.4);
  });

  it("takes the light from all around from the two times of the evening on either side", () => {
    expect(eveningAt(0)).toMatchObject({ from: 0, share: 0 });
    for (const played of MOMENTS) {
      const { from, share } = eveningAt(played);
      expect(EVENING[from + 1]).toBeDefined();
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });
});

it("mixes two lights without changing either", () => {
  const { day, night } = ATMOSPHERES;
  const sun = day.sun.clone();
  const half = between(day, night, 0.5);
  expect(half.sunPower).toBeCloseTo((day.sunPower + night.sunPower) / 2);
  expect(half.sun.length()).toBeCloseTo(1);
  expect(day.sun).toEqual(sun);
  expect(between(day, night, 1).fogColor).toBe(night.fogColor);
});
