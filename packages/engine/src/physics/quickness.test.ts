import { describe, expect, it } from "vitest";

import { quicknessOf } from "./quickness";

const LIGHT = quicknessOf({ weightKg: 72, softness: 0 });
const HEAVY = quicknessOf({ weightKg: 113, softness: 0.6 });

describe("how well a player gets his weight going", () => {
  it("is 1 for the average and for whoever has no weight yet", () => {
    expect(quicknessOf()).toBe(1);
    expect(quicknessOf({ heightCm: 190 })).toBe(1);
    expect(quicknessOf({ weightKg: NaN })).toBe(1);
    for (const weightKg of [0, -1, -179.31818181818184, -Infinity])
      expect(quicknessOf({ weightKg })).toBe(1);
    expect(quicknessOf({ weightKg: 89.8, softness: 0.2 })).toBeCloseTo(1, 1);
  });

  it.each([NaN, Infinity, -Infinity, "bad", "0.7"])(
    "uses ordinary softness for a damaged saved value %s",
    (softness) => {
      const imported = { weightKg: 105 };
      Object.assign(imported, { softness });
      expect(quicknessOf(imported)).toBe(quicknessOf({ weightKg: 105, softness: 0.2 }));
    },
  );

  it("is less for a heavier man, and least when the weight is fat", () => {
    const muscular = quicknessOf({ weightKg: 113, softness: 0 });
    expect(LIGHT).toBeGreaterThan(1.05);
    expect(muscular).toBeLessThan(1);
    expect(HEAVY).toBeLessThan(muscular);
    expect(HEAVY).toBeGreaterThanOrEqual(0.8);
  });
});
