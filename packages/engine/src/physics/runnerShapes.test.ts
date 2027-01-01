import { describe, expect, it } from "vitest";

import type { GroundSpot } from "../contract";
import { fallOf, runnerShapes } from "./runnerShapes";

const spot: GroundSpot = [-10, 0];
const down = 100;
const pushed = { since: 1, tick: 2, change: 4, push: [0, -4] as const };
const shape = (tick: number, approach: GroundSpot = spot) =>
  runnerShapes({ approach, to: spot, fall: fallOf({ down, pushed }, tick) });

describe("the runner's contact shapes after a knockdown", () => {
  it("keeps the hips on the runner's track and the body along the blow when he stops", () => {
    const moving = shape(30, [-10.06, 0]);
    const stopped = shape(31);
    expect(stopped).toEqual(moving);
    expect([stopped.x, stopped.z]).toEqual([0, -1]);
    expect(stopped.parts[0]!.start).toMatchObject({ x: 0, z: 0 });
    expect(stopped.parts.every(({ high }) => high.y < 0.55)).toBe(true);
    expect(stopped.parts.some(({ low }) => low.x < -0.9)).toBe(true);
    expect(stopped.parts.some(({ high }) => high.x > 0.9)).toBe(true);
  });

  it("raises the hips as he gets up and restores the ordinary shape at the standing tick", () => {
    const hips = (tick: number) => shape(tick).parts[0]!.start.y;
    expect(hips(88)).toBeGreaterThan(hips(60));
    expect(hips(99)).toBeGreaterThan(hips(88));
    expect(hips(99)).toBeLessThan(hips(down));
    expect(shape(down)).toEqual(runnerShapes({ approach: spot, to: spot }));
    expect(fallOf({ down }, down + 1)).toBeUndefined();
    expect(fallOf({ pushed }, 4)).toBeUndefined();
  });
});
