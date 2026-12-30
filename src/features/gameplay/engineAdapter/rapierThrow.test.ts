import { ballAt, type BallPath, type BatPhysics, thrownPath } from "@blipit/engine";
import { playGame, testSetup } from "@blipit/engine/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

const SHORTSTOP = [-10, -34] as const;
const FIRST = [19.4, -19.4] as const;
const TICKS = 50;

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const thrown = (options: Parameters<typeof thrownPath>[5] = {}) =>
  thrownPath(SHORTSTOP, FIRST, 36, 0, 0, { physics, targetHeight: 1.2, ...options });
const besideFirst = (path: BallPath) => {
  const { x, z } = ballAt(path, path.arrives!);
  return Math.hypot(x - FIRST[0], z - FIRST[1]);
};
const speedAt = ({ points }: BallPath, i: number) => {
  const [[t0, x0, h0, z0], [t1, x1, h1, z1]] = [points.at(i)!, points.at(i + 1)!];
  return (Math.hypot(x1 - x0, h1 - h0, z1 - z0) * TICKS) / (t1 - t0);
};

describe("a throw that Rapier moves", () => {
  it("gets to the bag when, where and as high as it was meant to", () => {
    const path = thrown();
    const far = Math.hypot(FIRST[0] - SHORTSTOP[0], FIRST[1] - SHORTSTOP[1]);
    expect(path.arrives! / TICKS).toBeCloseTo(far / 36, 2);
    expect(besideFirst(path)).toBeLessThan(0.05);
    expect(Math.abs(ballAt(path, path.arrives!).height - 1.2)).toBeLessThan(0.05);
    expect(path.lands).toBeGreaterThan(path.arrives!);
  });

  it("is let go faster than it arrives, with backspin", () => {
    const path = thrown();
    expect(speedAt(path, 0)).toBeGreaterThan(38);
    expect(speedAt(path, Math.floor(path.arrives! / 5) - 1)).toBeLessThan(35);
    // The top of the ball turns back toward the thrower, who throws to the right and the plate.
    const [, x, y, z] = path.spins![0]!;
    expect(x).toBeLessThan(0);
    expect(y).toBeCloseTo(0);
    expect(z).toBeGreaterThan(0);
  });

  it("hops before the bag when it is thrown low", () => {
    const path = thrown({ targetHeight: -0.5 });
    expect(path.lands).toBeLessThan(path.arrives!);
    expect(ballAt(path, path.arrives!).height).toBeGreaterThan(0);
    expect(besideFirst(path)).toBeLessThan(0.1);
  });

  it("drifts in a wind across it", () => {
    // Straight across, toward the third-base side of the plate.
    const wind = [-4, 8] as const;
    expect(besideFirst(thrown({ weather: { wind, celsius: 22.2 } }))).toBeGreaterThan(0.08);
  });

  it("rolls on when nobody has it, and stops inside the park", () => {
    const { points } = thrown();
    const [, x, height, z] = points.at(-1)!;
    expect(Math.hypot(x - FIRST[0], z - FIRST[1])).toBeGreaterThan(5);
    expect(height).toBeLessThan(0.01);
    expect(points.every(([, , above]) => above >= 0)).toBe(true);
  });
});

it("makes a game nobody watches end like the one with a picture", () => {
  const [watched, skipped] = [true, false].map(
    (tracks) => playGame(testSetup(5, { tracks }), { physics }).book,
  );
  expect(skipped).toEqual(watched);
});
