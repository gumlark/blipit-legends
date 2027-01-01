import { describe, expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

describe("whoever goes a few steps after a ball on the ground", () => {
  // Along with games 19 and 4, keep all eleven first pickups and both recoveries.
  // A second recovery here cannot cover a missing recovery in game 4.
  const total = { first: 0, loose: 0 };

  it.each([2, 1])(
    "takes them on his feet in game %i",
    async (seed) => {
      const seen = await checkShortChases(seed);
      total.first += seen.first;
      total.loose += seen.loose;
    },
    60_000,
  );

  it("covers first pickups and recoveries of a loose ball", () => {
    expect(total.first).toBeGreaterThanOrEqual(5);
    expect(total.loose).toBeGreaterThanOrEqual(1);
  });
});
