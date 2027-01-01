import { describe, expect, it } from "vitest";

import { takesWith } from "./pickupMotion";

const fly = { inAir: true, effort: "routine" } as const;
const ground = { ...fly, inAir: false };
const approach = { height: 1.55, scale: 1.065, gloveSide: false, falls: 4, sudden: false };

describe("the glove's height and which side to reach on", () => {
  it("keeps a tall fielder's glove at chest height for a bobble that a shorter fielder takes overhead", () => {
    expect(takesWith(fly, approach)).toBe("field_catch_chest");
    expect(takesWith(fly, { ...approach, scale: 0.93 })).toBe("field_catch_high");
  });

  it("gets behind a slow loose ball with time to set, but backhands one still rolling past", () => {
    const low = { ...approach, height: 0.037, falls: 0 };
    expect(takesWith(ground, { ...low, looseSpeed: 0.3 })).toBe("field_ground");
    expect(takesWith(ground, { ...low, looseSpeed: 4 })).toBe("field_backhand");
    expect(takesWith(ground, low)).toBe("field_backhand");
    expect(takesWith({ ...ground, effort: "dive" }, { ...low, looseSpeed: 0.3 })).toBe(
      "field_backhand",
    );
  });
});
