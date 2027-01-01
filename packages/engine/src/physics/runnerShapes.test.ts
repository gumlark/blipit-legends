import { describe, expect, it } from "vitest";

import type { GroundSpot } from "../contract";
import { fallOf, KNOCKDOWN_TICKS, runnerShapes, stillProne } from "./runnerShapes";

const spot: GroundSpot = [-10, 0];
const impact = 2;
const down = impact + KNOCKDOWN_TICKS;
const pushed = { since: 1, tick: 2, change: 4, push: [0, -4] as const };
const shape = (tick: number, approach: GroundSpot = spot) =>
  runnerShapes({ approach, to: spot, fall: fallOf({ down, pushed }, tick) });

describe("the runner's contact shapes after a knockdown", () => {
  it("keeps the incoming body through the impact tick and descends before lying flat", () => {
    const approach: GroundSpot = [-10.06, 0];
    const normal = runnerShapes({ approach, to: spot });
    expect(shape(impact - 1, approach)).toEqual(normal);
    expect(shape(impact, approach)).toEqual(normal);
    const hip = (tick: number) => shape(tick, approach).parts[0]!.start.y;
    expect(hip(impact + 1)).toBeGreaterThan(0.8);
    expect(hip(impact + 10)).toBeGreaterThan(0.45);
    expect(hip(impact + 10)).toBeLessThan(0.55);
    expect(hip(impact + 20)).toBeCloseTo(0.175);
    expect(stillProne({ down }, impact + 19)).toBe(false);
    expect(stillProne({ down }, impact + 20)).toBe(true);
    expect(stillProne({ down }, down - 57)).toBe(false);
  });

  it("times the descent from the stand tick even without a saved push", () => {
    const at = (tick: number) =>
      runnerShapes({ approach: spot, to: spot, fall: fallOf({ down }, tick) });
    expect(at(impact)).toEqual(runnerShapes({ approach: spot, to: spot }));
    expect(at(impact + 10).parts[0]!.start.y).toBeCloseTo(0.4725);
    expect(at(impact + 20).parts).toEqual(shape(30).parts);
  });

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
