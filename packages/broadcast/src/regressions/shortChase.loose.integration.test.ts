import { describe, expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

describe("whoever goes a few steps after a ball on the ground", () => {
  const total = { first: 0, loose: 0 };

  it.each([2, 19, 1, 4])(
    "takes them on his feet in game %i",
    async (seed) => {
      const seen = await checkShortChases(seed);
      total.first += seen.first;
      total.loose += seen.loose;
    },
    60_000,
  );

  it("covers first pickups and recoveries of a loose ball", () => {
    expect(total.first).toBeGreaterThan(1);
    expect(total.loose).toBeGreaterThan(1);
  });
});
