import { expect, it } from "vitest";

import { turnFor } from "./baserunning";

it("a real turn is bounded by both the recorded advance and the return throw", () => {
  expect(turnFor({ arrive: 8, turnLimit: 6.5 })).toBe(6.5);
  expect(turnFor({ arrive: 8, turnLimit: 6.5, ballAt: 9 })).toBe(0);
  expect(turnFor({ arrive: 8, turnLimit: 0.01 })).toBe(0);
});
