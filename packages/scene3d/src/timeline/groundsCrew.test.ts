import { describe, expect, it } from "vitest";

import { dragsAt, dragsBefore, halfOf, lastDragged } from "./groundsCrew";

const PARKS = Array.from({ length: 400 }, (_, i) => `team-${i}`);

describe("a park's grounds crew", () => {
  it("keeps to its own routine, always twice a game and always in a break", () => {
    for (const park of PARKS) {
      expect(dragsAt(park)).toEqual(dragsAt(park));
      const breaks = dragsAt(park);
      expect(breaks).toHaveLength(2);
      for (const half of breaks) expect(half).toBeGreaterThan(3);
      expect(breaks[1]).toBeLessThanOrEqual(halfOf(7, 1));
    }
  });

  it("comes out after the third and the sixth in most parks, and in the seventh-inning stretch in some", () => {
    const share = (inning: number, half: 0 | 1): number =>
      PARKS.filter((park) => dragsBefore(park, inning, half)).length / PARKS.length;
    expect(share(4, 0)).toBeGreaterThan(0.6);
    expect(share(7, 0)).toBeGreaterThan(0.35);
    expect(share(7, 1)).toBeGreaterThan(0.25);
    expect(share(7, 0) + share(7, 1)).toBeLessThan(1);
    expect(share(1, 0)).toBe(0);
  });

  it("leaves dirt that has been dragged at the latest in the seventh, extra innings or not", () => {
    for (const park of PARKS.slice(0, 40)) {
      const [first, second] = dragsAt(park);
      expect(lastDragged(park, 0)).toBe(0);
      expect(lastDragged(park, first - 1)).toBe(0);
      expect(lastDragged(park, first)).toBe(first);
      expect(lastDragged(park, second - 1)).toBe(first);
      expect(lastDragged(park, halfOf(12, 1))).toBe(second);
    }
  });
});
