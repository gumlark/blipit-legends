import { describe, expect, it } from "vitest";

import { BEARDS } from "./faceZones";

/** From the corner of the jaw up beside the ear, into the hair on the head. */
const UP_TO_THE_HAIR = Array.from({ length: 11 }, (_, i): [number, number] => [
  0.2 - 0.0008 * i,
  0.58 + 0.01 * i,
]);

describe("a beard", () => {
  it.each(["stubble", "chinstrap", "short", "full", "long"] as const)(
    "meets the sideburns without a gap when it is %s",
    (style) => {
      const thickest = BEARDS[style](0.18, 0.55);
      expect(thickest).toBeGreaterThan(0.3);
      for (const [x, v] of UP_TO_THE_HAIR) {
        expect(BEARDS[style](x, v) / thickest, `at ${v}`).toBeGreaterThan(0.45);
      }
      // It thins out in the hair, and stays off the temples.
      expect(BEARDS[style](0.195, 0.75)).toBeLessThan(0.02);
      expect(BEARDS[style](0.14, 0.7)).toBeLessThan(0.02);
    },
  );

  it.each(["goatee", "mustache"] as const)("stays round the mouth as a %s", (style) => {
    for (const [x, v] of UP_TO_THE_HAIR) expect(BEARDS[style](x, v)).toBe(0);
  });
});
