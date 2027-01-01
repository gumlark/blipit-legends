import { describe, expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

describe("whoever goes a few steps after a ball on the ground", () => {
  // This and the other two-game file cover the original eleven pickups
  // and two recoveries. Neither pair can cover a missing recovery in the other.
  const total = { first: 0, loose: 0 };

  it.each([19, 4])(
    "takes them on his feet in game %i",
    async (seed) => {
      const seen = await checkShortChases(seed);
      total.first += seen.first;
      total.loose += seen.loose;
    },
    60_000,
  );

  it("covers first pickups and recoveries of a loose ball", () => {
    expect(total.first).toBeGreaterThanOrEqual(6);
    expect(total.loose).toBeGreaterThanOrEqual(1);
  });
});
