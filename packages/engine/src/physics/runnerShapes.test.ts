import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { GroundSpot, RunnerNow } from "../contract";
import type { BatPhysics } from "./batPhysics";
import { slidePoint } from "./slide";
import { touchRunner } from "./tag";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});

type Slide = NonNullable<RunnerNow["slide"]>;
const slide = (kind: Slide["kind"], lateral = 0): Slide => ({
  kind,
  bag: 2,
  way: 1,
  start: 1,
  phase: "enter",
  offset: -0.12,
  lateral,
  speed: 7,
  entry: 2.5,
  aim: lateral,
  drag: 4,
  brace: 7,
});

// Cross the chosen spot on the runner while both players travel 12 cm.
// First to second is northwest in park coordinates. Returning to first reverses it.
const swipe = (pose: Slide, [ahead, right]: GroundSpot, high: number, low: number) => {
  const [x, z] = slidePoint(pose);
  const d = -Math.SQRT1_2 * pose.way;
  const glove = {
    from: { x: x + d * (ahead - right), y: high, z: z + d * (ahead + right) },
    delta: { x: d * 0.12, y: low - high, z: d * 0.12 },
  };
  return touchRunner(physics, glove, [x, z], [x + d * 0.12, z + d * 0.12], pose, 0, 1);
};

describe("Rapier tags against separate clothed body segments", () => {
  it("lets the glove pass between planted shoes but catches the outside ankle", () => {
    const lead: GroundSpot = [-10, 0];
    const across = (z: number) =>
      touchRunner(
        physics,
        {
          from: { x: -10.4, y: 0.18, z },
          delta: { x: 0.8, y: 0, z: 0 },
        },
        lead,
        lead,
        undefined,
        0,
        1,
      );
    expect(across(0)).toBeNull();
    expect(across(0.35)?.when).toBeGreaterThan(0);
    expect(across(-0.35)?.when).toBeLessThan(1);
  });

  it("catches the helmet above the shoulders and a lifted shoe behind a running player", () => {
    const drop = (x: number, y: number) =>
      touchRunner(
        physics,
        {
          from: { x, y, z: 0 },
          delta: { x: 0.14, y: -0.35, z: 0 },
        },
        [0, 0],
        [0.14, 0],
        undefined,
        0,
        1,
      );
    expect(drop(0.17, 2.06)?.point[1]).toBeGreaterThan(1.76);
    expect(drop(-0.62, 1)).not.toBeNull();
    expect(drop(0.62, 1)).toBeNull();
    expect(drop(0.08, 0.35)).toBeNull();
  });

  it("keeps the reaching hand on the same side across the instant of arrival", () => {
    const at: GroundSpot = [4, -6];
    const glove = { from: { x: 4.08, y: 1.39, z: -6.35 }, delta: { x: 0, y: -0.36, z: 0 } };
    const hit = touchRunner(physics, glove, at, at, undefined, 0.5, 1, [4, -5.9]);
    expect(hit?.when).toBeGreaterThan(0.5);
    expect(hit?.point[2]).toBeCloseTo(-6.35, 1);
    expect(touchRunner(physics, glove, at, at, undefined, 0.5, 1, [4, -6.1])).toBeNull();
  });

  it("reaches a raised knee and a bracing hand on a feet-first slide", () => {
    expect(swipe(slide("feet"), [-0.56, -0.33], 0.55, 0.22)).not.toBeNull();
    expect(swipe(slide("feet"), [-1.16, -0.73], 0.92, 0.5)).not.toBeNull();
    expect(swipe(slide("feet"), [-0.56, 0.55], 0.55, 0.22)).toBeNull();
  });

  it("finds the helmet and trailing cleat of a diving runner but clears the legs from above", () => {
    const head = slide("head");
    expect(swipe(head, [-0.35, -0.05], 0.81, 0.49)?.when).toBeGreaterThan(0);
    expect(swipe(head, [-2.05, -0.17], 0.51, 0.12)).not.toBeNull();
    expect(swipe(head, [-1.4, 0], 0.51, 0.36)).toBeNull();
    expect(swipe({ ...head, bag: 1, way: -1 }, [-2.05, -0.17], 0.51, 0.12)).not.toBeNull();
  });

  it.each([-1, 1])("mirrors the bent hook and leaves its inside clear on side %i", (side) => {
    const hook = slide("hook", 0.17 * side);
    expect(swipe(hook, [0.71, 0.81 * side], 0.5, 0.1)).not.toBeNull();
    expect(swipe(hook, [0.16, 0.49 * side], 0.81, 0.43)).not.toBeNull();
    expect(swipe(hook, [0.16, -0.49 * side], 0.81, 0.43)).toBeNull();
    expect(swipe(hook, [-0.9, 0.2 * side], 0.43, 0.16)).toBeNull();
  });

  it("avoids far casts and still finds the first contact across the whole path", () => {
    let casts = 0;
    const counted: BatPhysics = {
      sweepSphereCapsule: (query) => {
        casts++;
        return physics.sweepSphereCapsule(query);
      },
    };
    const along = (z: number) =>
      touchRunner(
        counted,
        {
          from: { x: 0.38, y: 0.86, z },
          delta: { x: -0.64, y: 0, z: 0 },
        },
        [0, 0],
        [0.12, 0],
        undefined,
        0,
        1,
      );
    expect(along(4)).toBeNull();
    expect(casts).toBe(0);
    expect(along(0)?.when).toBeCloseTo((0.38 - 0.115 - 0.175) / 0.76, 4);
    expect(casts).toBeGreaterThan(0);
    expect(casts).toBeLessThan(8);
  });
});
