import { describe, expect, it } from "vitest";

import type { Bag, Umpire } from "../contract";
import { BAG_AT } from "../physics";
import { diceFor } from "../random";
import { judgeBase } from "./judgeBase";

const dice = diceFor(3, 9);
const umpire: Umpire = { id: "second", name: "A", zone: "average", missRate: 0 };
const precise = { first: umpire, second: umpire, third: umpire, plate: umpire };

describe("the base umpire's view", () => {
  const makeCall = (gap: number, rate: number, noise: number, bag: Bag = 2, screened = true) => {
    const crew = { ...precise, second: { ...umpire, missRate: rate } };
    const [x, z] = BAG_AT[bag];
    return judgeBase(
      crew,
      { ...dice, normal: () => noise },
      "R",
      "SS",
      bag,
      "tag",
      screened ? [x, z + 0.4] : [x + 0.4, z],
      8,
      8 + gap * 50,
      [x, 0.2, z],
    );
  };
  it("preserves the true ordering on a screened close call, including a tag that was late", () => {
    const late = makeCall(-0.001, 70, 1);
    expect(late).toMatchObject({
      screened: true,
      out: true,
      correct: false,
      contactTick: 8,
      arrivalTick: 7.95,
    });
    expect(makeCall(-0.001, 70, 1, 2, false)).toMatchObject({
      out: false,
      correct: true,
      screened: false,
    });
    expect(makeCall(0.001, 70, -1)).toMatchObject({ out: false, correct: false });
  });
  it("respects crew assignment, clear margins and exact ties", () => {
    for (const base of [1, 2, 3, 4] as const) {
      expect(makeCall(0.001, 0, -10, base).out).toBe(true);
      expect(makeCall(0.01, 500, -10, base).out).toBe(true);
      expect(makeCall(-0.01, 500, 10, base).out).toBe(false);
      expect(makeCall(0, 500, 10, base).out).toBe(false);
    }
  });
});
