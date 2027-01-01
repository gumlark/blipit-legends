import { describe, expect, it } from "vitest";

import { compression, partners, plantsDuring } from "./jostle";

it("includes plants through the last instant and retains the order of simultaneous stops", () => {
  expect(
    plantsDuring(
      [
        { plant: 0.019 },
        {},
        { plant: 0.0201 },
        { plant: 0.007 },
        { plant: 0 },
        { plant: 0.007 },
        { plant: 0.02 },
      ],
      0.02,
    ),
  ).toEqual([
    { i: 3, plant: 0.007 },
    { i: 5, plant: 0.007 },
    { i: 0, plant: 0.019 },
    { i: 6, plant: 0.02 },
  ]);
});

describe("the soft layer", () => {
  it("never pulls, even when the relative speed alone would start a spring", () => {
    expect(compression(-0.001, -6)).toBe(0);
    expect(compression(0, -6)).toBe(0);
    expect(compression(0.01, 1)).toBe(0);
    expect(compression(0.01, 0)).toBeCloseTo(200, 8);
    expect(compression(0.01, -1)).toBeCloseTo(900, 8);
  });
});

describe("direct contacts", () => {
  it("attributes a chain by the largest local impulse, preserving roster order in a tie", () => {
    expect(
      partners(5, [
        { a: 0, b: 1, impulse: 0 },
        { a: 0, b: 2, impulse: 5 },
        { a: 1, b: 2, impulse: 6 },
        { a: 1, b: 3, impulse: 6 },
        { a: 2, b: 4, impulse: 0 },
      ]),
    ).toEqual([2, 2, 1, 1, null]);
  });
  it("keeps both players unmarked when no one touches", () => {
    expect(partners(2, [])).toEqual([null, null]);
  });
});
