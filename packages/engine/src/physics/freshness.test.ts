import { describe, expect, it } from "vitest";

import { freshness } from "./pitch";

describe("recovery between innings", () => {
  it("loses command after a long half even early, then recovers from that stretch", () => {
    const fresh = freshness({ pitches: 35, thisHalf: 12 }, 0);
    const busy = freshness({ pitches: 35, thisHalf: 30 }, 0);
    expect(fresh).toBe(1);
    expect(busy).toBeLessThan(fresh);
    expect(freshness({ pitches: 35 }, 0)).toBe(fresh);
  });

  it("counts overlapping fatigue once and still wears down a starter across innings", () => {
    const late = freshness({ pitches: 100, thisHalf: 0 }, 0);
    expect(late).toBeLessThan(freshness({ pitches: 100 }, 10));
    expect(freshness({ pitches: 100, thisHalf: 30 }, 0)).toBe(late);
    expect(freshness({ pitches: 150, thisHalf: 50 }, 0)).toBe(0.6);
  });
});
