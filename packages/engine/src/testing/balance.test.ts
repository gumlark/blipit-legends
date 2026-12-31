import { expect, it } from "vitest";

import { BalanceReport } from "./balance";
import { gapMetres, rounded } from "./balanceTracks";
import { testSetup } from "./teams";

it("counts a turn up the next baseline only after the last touch", () => {
  expect(() => new BalanceReport().play(testSetup(1))).toThrow("tracks");
  // Second base is near (0, -38.8) metres. A run past it, a return and a turn to third.
  const track = {
    every: 2,
    from: 0,
    who: ["r"],
    rows: [
      [-400, -3400],
      [0, -3880],
      [400, -4280],
      [0, -3880],
      [-400, -3480],
    ],
  };
  expect(rounded(track, "r", 3, 2)).toBe(true);
  expect(rounded({ ...track, rows: track.rows.slice(0, 4) }, "r", 3, 2)).toBe(false);
  expect(rounded(track, "other", 3, 2)).toBe(false);
  expect(rounded(null, "r", 3, 2)).toBe(false);
  const pickup = {
    type: "fielded",
    n: 1,
    pitchNo: 1,
    by: "r",
    inAir: false,
    effort: "routine",
    tick: 2,
  } as const;
  expect(gapMetres(track, pickup)).toBeCloseTo(Math.sqrt(4 * 4 + 4.8 * 4.8));
  expect(gapMetres(track, { ...pickup, by: "other" })).toBeUndefined();
  expect(gapMetres(null, pickup)).toBeUndefined();
});
