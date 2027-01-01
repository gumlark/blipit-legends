import { expect, it } from "vitest";

import { gloveAt, GLOVES, wornBy } from "./pocket";

it.each(["P", "C", "1B", "2B", "SS", "3B", "LF", "CF", "RF"] as const)(
  "keeps the leather and varies the arm behind it at %s",
  (spot) => {
    const glove = gloveAt(spot);
    const reference = glove.held;
    expect(wornBy(glove)).toBe(reference);
    expect(wornBy(glove, { heightCm: 183, weightKg: 84 })).toEqual(reference);
    const heavy = wornBy(glove, { weightKg: 105 });
    expect(heavy.mass - reference.mass).toBeCloseTo(0.25);
    expect(heavy.inertia).toBeCloseTo(0.015, 6);
    expect(heavy.walls).toBe(reference.walls);
    expect(heavy.sheet).toBe(reference.sheet);
    expect(heavy.bottom).toBe(reference.bottom);
    expect(heavy.braked).toBe(reference.braked);
    const tall = wornBy(glove, { heightCm: 201.3 });
    expect(tall.mass).toBe(reference.mass);
    expect(tall.inertia).toBeCloseTo(0.01452, 6);
    expect(wornBy(glove, { weightKg: 63 }).mass).toBeCloseTo(reference.mass - 0.25);
    expect(glove.held.inertia).toBe(0.012);
  },
);

it("keeps the old glove for unusable measurements", () => {
  for (const body of [
    { weightKg: 0 },
    { heightCm: -1 },
    { weightKg: NaN },
    { heightCm: Infinity },
  ]) {
    expect(wornBy(GLOVES.first, body)).toBe(GLOVES.first.held);
  }
});
