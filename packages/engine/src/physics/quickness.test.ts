import { describe, expect, it } from "vitest";

import type { FielderNow } from "../contract";
import { LEG } from "./field";
import { fielderTime, jumpOff, moveToward, runnerTime } from "./move";
import { quicknessOf } from "./quickness";

const LIGHT = quicknessOf({ weightKg: 72, softness: 0 });
const HEAVY = quicknessOf({ weightKg: 113, softness: 0.6 });

describe("how well a player gets his weight going", () => {
  it("is 1 for the average and for whoever has no weight yet", () => {
    expect(quicknessOf()).toBe(1);
    expect(quicknessOf({ heightCm: 190 })).toBe(1);
    expect(quicknessOf({ weightKg: NaN })).toBe(1);
    expect(quicknessOf({ weightKg: 89.8, softness: 0.2 })).toBeCloseTo(1, 1);
  });

  it("is less for a heavier man, and least when the weight is fat", () => {
    const muscular = quicknessOf({ weightKg: 113, softness: 0 });
    expect(LIGHT).toBeGreaterThan(1.05);
    expect(muscular).toBeLessThan(1);
    expect(HEAVY).toBeLessThan(muscular);
    expect(HEAVY).toBeGreaterThanOrEqual(0.8);
  });

  it("makes 111 kg take 2% to 6% longer over 10 m than 93 kg, as in rugby", () => {
    const over = (weightKg: number, softness: number) =>
      runnerTime(10, 0, 9, quicknessOf({ weightKg, softness }));
    const ratio = over(111, 0.4) / over(93, 0.2);
    expect(ratio).toBeGreaterThan(1.02);
    expect(ratio).toBeLessThan(1.06);
  });

  it("leaves the top speed to the rating", () => {
    expect(jumpOff(4, 8.5, LIGHT).pace).toBe(8.5);
    expect(jumpOff(4, 8.5, HEAVY).pace).toBe(8.5);
    const later = runnerTime(LEG, 0, 8.23, HEAVY) - runnerTime(LEG, 0, 8.23, LIGHT);
    expect(later).toBeGreaterThan(0.1);
    expect(later).toBeLessThan(0.25);
  });

  it("lets a heavy fielder start later and need more room to stop", () => {
    const fielder = (quick: number): FielderNow => ({
      ...{ id: "f", spot: "CF", x: 0, z: 0, vx: 0, vz: 0, speed: 8.23, quick },
      ...{ arm: 33, busyUntil: 0, ran: 0, lunge: null },
    });
    const [light, heavy] = [fielder(LIGHT), fielder(HEAVY)];
    for (let i = 0; i < 40; i++) for (const f of [light, heavy]) moveToward(f, [50, 0]);
    expect(light.x).toBeGreaterThan(heavy.x + 0.3);
    const room = [light, heavy].map((f) => {
      const from = f.x;
      f.vx = 8;
      for (let i = 0; i < 60; i++) moveToward(f, null);
      return f.x - from;
    });
    expect(room[1]).toBeGreaterThan(room[0]! * 1.1);
    expect(fielderTime(fielder(HEAVY), [12, 0], 1)).toBeGreaterThan(
      fielderTime(fielder(LIGHT), [12, 0], 1),
    );
  });
});
