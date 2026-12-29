import { battedPath } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { flightPosition, lofted } from "@blipit/scene3d/timeline/ballistics";
import { expect, it } from "vitest";

import { battedKeys, legsThrough, TICKS } from "./recordedBall";

/** Metres between a hit as the new engine works it out and as it is drawn from its two ends. */
const strays = (speed: number, angle: number) => {
  const { points, lands } = battedPath({ speed, angle, spray: 12 }, 0);
  const flying = points.filter(([tick]) => tick <= lands);
  const [first, last] = [flying[0], flying[flying.length - 1]].map(
    ([, x, h, z]): Vec3 => [x, h, z],
  );
  const drawn = lofted(0, lands / TICKS, first, last);
  const gaps = flying.map(([tick, x, h, z]) => {
    const at = flightPosition(drawn, tick / TICKS);
    return Math.hypot(at[0] - x, at[1] - h, at[2] - z);
  });
  return Math.max(...gaps);
};

it("draws a hit on the arc that the new engine's air gives it", () => {
  const off: number[] = [];
  for (const speed of [28, 34, 40, 44])
    for (const angle of [10, 16, 24, 32, 42, 55]) off.push(strays(speed, angle));
  // With gravity alone they were 7 metres off on average, and 16 at worst.
  expect(off.reduce((a, b) => a + b, 0) / off.length).toBeLessThan(1.2);
  expect(Math.max(...off)).toBeLessThan(3);
});

it("draws a hit within a hand of where the new engine recorded it, until it lands", () => {
  for (const speed of [28, 36, 44])
    for (const angle of [10, 24, 42]) {
      const path = battedPath({ speed, angle, spray: 12 }, 0);
      const [, x, h, z] = path.points[0];
      const keys = battedKeys(path, { t0: 0, from: [x, h, z] }).filter(
        ({ t }) => t <= path.lands / TICKS,
      );
      const [leg] = legsThrough(keys);
      const gaps = keys.map(({ t, at }) => {
        const drawn = flightPosition(leg, t);
        return Math.hypot(...drawn.map((v, i) => v - at[i]));
      });
      expect(Math.max(...gaps), `${speed} m/s, ${angle} degrees`).toBeLessThan(0.3);
    }
});
