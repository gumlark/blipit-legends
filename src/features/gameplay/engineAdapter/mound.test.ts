import {
  type BallPath,
  type BatPhysics,
  battedPath,
  type Launch,
  moundHeight,
} from "@blipit/engine";
import { beforeAll, describe, expect, it } from "vitest";

import { loadGamePhysics } from "./physics";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const hit = (speed: number, angle: number, spray = 0): Launch => ({
  speed,
  angle,
  spray,
  spin: [-60, 0, 0],
  origin: [0, 0.8, 0],
});
const path = (launch: Launch): BallPath => battedPath(launch, 0, undefined, physics);
const onMound = ({ points }: BallPath) => points.filter(([, x, , z]) => moundHeight(x, z) > 0);

describe("a ground ball over the pitcher's mound", () => {
  it.each([
    [36, -5],
    [40, -2.2],
    [30, -10],
    [20, -10],
  ])("hops off its front at %d m/s, by no more than the slope gives it", (speed, angle) => {
    const over = onMound(path(hit(speed, angle)));
    expect(over.length).toBeGreaterThan(5);
    for (const [, x, height, z] of over) {
      expect(height).toBeGreaterThanOrEqual(moundHeight(x, z) - 0.001);
      expect(height).toBeLessThan(1.4);
    }
    // A fast one has left the ground where the back of the mound falls away.
    if (speed >= 30) expect(over.at(-1)![2]).toBeGreaterThan(0.2);
  });

  it("lies on the slope, not in it", () => {
    const [, x, height, z] = path(hit(14, -15)).points.at(-1)!;
    expect(moundHeight(x, z)).toBeGreaterThan(0);
    expect(height).toBeCloseTo(moundHeight(x, z), 2);
  });
});
