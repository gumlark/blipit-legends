import { expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

it("keeps the fielder on his feet through four first pickups in game 19", async () => {
  const seen = await checkShortChases(19);
  expect(seen.first).toBeGreaterThanOrEqual(4);
}, 60_000);
