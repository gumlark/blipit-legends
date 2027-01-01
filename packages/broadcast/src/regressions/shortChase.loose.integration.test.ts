import { expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

// Game 1 accounts for all six short chases in the original pair with game 2.
it("keeps fielders on their feet through five pickups and a recovery in game 1", async () => {
  const seen = await checkShortChases(1);
  expect(seen.first).toBeGreaterThanOrEqual(5);
  expect(seen.loose).toBeGreaterThanOrEqual(1);
}, 60_000);
