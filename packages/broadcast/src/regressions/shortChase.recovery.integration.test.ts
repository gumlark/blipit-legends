import { describe, expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

describe("whoever goes a few steps after a ball on the ground", () => {
  // The original 19/4 pair must still cover six first pickups and a recovery.
  // Four of those pickups are tested separately in shortChase.pickups.
  it("takes them on his feet in game 4", async () => {
    const seen = await checkShortChases(4);
    expect(seen.first).toBeGreaterThanOrEqual(2);
    expect(seen.loose).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
