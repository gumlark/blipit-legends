import { describe, expect, it } from "vitest";

import { projectedThrow } from "../brains/view";
import type { FielderNow } from "../contract";
import { moveToward, TICKS } from "../physics";
import type { BodyResponse } from "../physics/bodyResponse";

const player = (): FielderNow => ({
  id: "SS",
  spot: "SS",
  speed: 8,
  arm: 34,
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  ran: 0,
  busyUntil: 0,
  lunge: null,
});

const support = { windup: 0.26, kneeWindup: 0.26, kneeRatio: 0.93 };
const body: BodyResponse = {
  ...support,
  drive: 6.9,
  stop: 15,
  landing: 2.3,
  brace: 13,
  rig: {
    heightCm: 183,
    massKg: 84,
    stepSeconds: 0.02,
    grip: 0.95,
    run: [],
    field: [],
    slide: [],
    throw: [],
  },
};

describe("support on the field", () => {
  it("brakes into a turn without using the braking force to accelerate", () => {
    for (const wetness of [0, 0.5, 1]) {
      const f = player();
      f.vx = 0.02;
      for (const goal of [
        [0, 20],
        [-18, 3],
        [18, -6],
        [0, 0],
      ] as const) {
        for (let step = 0; step < 50; step++) {
          const { vx, vz } = f;
          moveToward(f, goal, body, wetness);
          const grip = 1 - wetness * 0.25;
          expect(Math.hypot(f.vx - vx, f.vz - vz)).toBeLessThanOrEqual(
            (body.stop * grip) / TICKS + 1e-9,
          );
          expect(Math.hypot(f.vx, f.vz) - Math.hypot(vx, vz)).toBeLessThanOrEqual(
            (4.6 * grip) / TICKS + 1e-9,
          );
        }
      }
    }
  });
  it("keeps a slide moving on a slick surface and respects a weaker push", () => {
    const f = player(),
      wet = player(),
      limited = player();
    moveToward(f, [20, 0], body);
    moveToward(wet, [20, 0], body, 1);
    moveToward(limited, [20, 0], { ...body, drive: 2 });
    expect(limited.vx).toBeCloseTo(2 / TICKS);
    expect(wet.vx).toBeLessThan(f.vx);
    wet.vx = f.vx = 6;
    moveToward(f, null, body);
    moveToward(wet, null, body, 1);
    expect(wet.vx).toBeGreaterThan(f.vx);
  });
  it("projects release on the actual supporting limb for a short relay and at the standing tick", () => {
    const f = player();
    f.skid = { kind: "slide", knees: 50, stand: 75 };
    f.busyUntil = 50;
    const view = {
      tick: 40,
      reference: { ...support, kneeRatio: 0.7 },
      support: new Map([[f.id, support]]),
    };
    expect(projectedThrow(view, f, 0, 42).ready).toBeCloseTo(0.46);
    expect(projectedThrow(view, f, 0, 42).arm).toBeCloseTo(f.arm * support.kneeRatio);
    for (const [metres, exchange] of [
      [42.01, 0],
      [42, 0.7],
      [42, 0.699],
    ] as const) {
      const shot = projectedThrow(view, f, exchange, metres);
      expect(shot.ready).toBeCloseTo(0.96);
      expect(shot.arm).toBe(f.arm);
    }
  });
});
