import { expect, it } from "vitest";

import { checkShortChases } from "./shortChase.testHelper";

it("keeps the turns at ground balls and backhands under control in game 2", async () => {
  // This game exercises the hip turns even when no run qualifies as a short chase.
  expect.hasAssertions();
  await checkShortChases(2);
}, 60_000);
