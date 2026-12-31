import { expect, it } from "vitest";

import { commandSpread } from "./pitch";

it("keeps command valuable while leaving release error for the best pitchers", () => {
  const [poor, average, good, great] = [-10, 0, 10, 20].map(commandSpread);
  expect(average).toBe(1);
  expect(poor!).toBeGreaterThan(average!);
  expect(average!).toBeGreaterThan(good!);
  expect(good!).toBeGreaterThan(great!);
  expect(good! - great!).toBeLessThan(average! - good!);
  expect(great!).toBeGreaterThan(0);
});
