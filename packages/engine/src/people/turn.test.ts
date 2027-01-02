import { expect, it } from "vitest";

import { turnTime } from "./index";

it("an outfielder can get a throw away sooner on a short chase than after a long run", () => {
  const full = turnTime("CF", 30);
  expect(turnTime("RF", 18)).toBeLessThan(full);
  expect(turnTime("LF", 18, true)).toBeLessThan(turnTime("LF", 18));
  expect(turnTime("CF", 0)).toBe(0);
  expect(turnTime("CF", 60)).toBe(full);
});
