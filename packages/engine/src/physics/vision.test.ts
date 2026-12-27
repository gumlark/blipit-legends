import { expect, it } from "vitest";

import type { BallPath, PitchFlight, Triple } from "../contract";
import { RADIUS } from "./impact";
import { glare, gloveMargin, readRelease } from "./vision";

const sun: Triple = [-0.78, 0.36, 0.2];

it("depends on the angle between sunlight and the view, not light direction alone", () => {
  expect(glare(sun, ...sun)).toBe(1);
  expect(glare(sun, 0.78, 0.36, -0.2)).toBe(0);
  expect(glare([0, -1, 0], 0, -5, 0)).toBe(0);
  expect(glare(sun, 0, 0, 0)).toBe(0);
  expect(glare([0, 1, 0], 0, 1, 0.27)).toBeGreaterThan(0);
  expect(glare([0, 1, 0], 0, 1, 0.27)).toBeLessThan(1);
});
it("leaves a normal read alone and only loses the late correction into a low sun", () => {
  const flight: PitchFlight = {
    kind: "slider",
    speed: 40,
    arrives: 0.42,
    spot: { x: 0.3, y: 0.2 },
    seen: { x: 0, y: 0.4 },
    tracked: { x: 0.1, y: 0.3 },
    release: [-0.56, 1.9, -16],
    spin: [5, -7, 232],
  };
  const raw = structuredClone(flight);
  readRelease(flight, sun, "R");
  expect(flight).toEqual(raw);
  readRelease(flight, [0, 0.1, -1], "R");
  expect(flight).toEqual({ ...raw, tracked: raw.seen });
});
it("only reduces tracking precision for the observer looking into glare before a catch", () => {
  const f = { x: 0, z: -90, vx: 0, vz: 0 };
  const path: BallPath = {
    points: [
      [0, -7.8, 5.31, -88],
      [5, -3.9, 3.51, -89],
      [10, 0, 1.71, -90],
      [14, 2, 0, -91],
    ],
    lands: 14,
    startTick: 100,
    leaves: null,
  };
  expect(gloveMargin(path, 110, f, sun)).toBeCloseTo(2 * RADIUS);
  expect(gloveMargin(path, 110, { ...f, x: -11 }, sun)).toBe(0);
  expect(gloveMargin(path, 114, f, sun)).toBe(0);
  expect(gloveMargin(path, 100, f, sun)).toBe(0);
});
