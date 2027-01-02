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

it("keeps more of a precise read than of the average error for that pitch", () => {
  // Half the usual error on both axes gives a residual below the mean.
  // The new observation can soften it without wiping out most of the advantage.
  const small = stillWrong(0.5, 0.5);
  for (const kind of [
    "fastball",
    "sinker",
    "cutter",
    "curveball",
    "slider",
    "changeup",
    "splitter",
  ] as const) {
    const typical = residualRead(kind, 1);
    const precise = residualRead(kind, small);
    expect(precise).toBeGreaterThan(small * typical);
    expect(precise).toBeLessThan(((small + 1) / 2) * typical);
  }
});

it("leaves splitter deception to the pitch's movement and first read", () => {
  // Extra drop and timing are already present before the hitter adjusts the bat.
  expect(residualRead("splitter", 1)).toBe(1);
});
