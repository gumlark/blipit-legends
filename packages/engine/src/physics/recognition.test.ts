import { expect, it } from "vitest";

import { residualRead, stillWrong } from "./pitch";

it("dampens both extremes of the first read while keeping a difference between pitches", () => {
  const close = stillWrong(0, 0);
  const fooled = stillWrong(0, 3);
  const slight = residualRead("fastball", close);
  const big = residualRead("fastball", fooled);
  expect(slight).toBeGreaterThan(close);
  expect(big).toBeGreaterThan(slight);
  expect(big).toBeLessThan(fooled);
  expect(residualRead("sinker", 1)).toBeLessThan(residualRead("fastball", 1));
  expect(residualRead("slider", 1)).toBeGreaterThan(residualRead("fastball", 1));
});
