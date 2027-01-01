import { expect, it } from "vitest";

import { BATTERS_BOX, BOX_ROUND, boxOutline, fromBox, roundBox } from "../../field/groundCare";

const [wide, long] = BATTERS_BOX.half;

it.each([1, -1] as const)("follows both halves of every box edge on side %i", (side) => {
  for (const metres of [
    0,
    0.3,
    long,
    long + wide,
    BOX_ROUND / 2,
    3 * (long + wide),
    BOX_ROUND - 0.1,
  ]) {
    const at = fromBox(side, boxOutline(metres));
    expect(roundBox(side, at)).toBeCloseTo(metres, 8);
  }
  // Both sides of a stripe meet the crew at the same time.
  for (const offset of [-0.04, 0.04]) {
    expect(roundBox(side, fromBox(side, [wide + offset, 0.3]))).toBeCloseTo(0.3);
    expect(roundBox(side, fromBox(side, [0, -long + offset]))).toBeCloseTo(3 * (long + wide));
  }
});

it("puts the opening strokes at opposite ends of the outer lines", () => {
  const x = BATTERS_BOX.at[0] + wide;
  const z = BATTERS_BOX.at[1] - 0.3;
  expect(roundBox(1, [x, z])).toBeCloseTo(0.3);
  expect(roundBox(-1, [-x, z])).toBeCloseTo(BOX_ROUND - 0.3);
});
