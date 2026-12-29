import { describe, expect, it } from "vitest";

import type { SeriesPlace } from "./seriesPlace";
import { clinches } from "./seriesPlace";

const series = (place: Partial<SeriesPlace>): SeriesPlace => ({
  round: "semifinal",
  number: 1,
  bestOf: 3,
  wins: [0, 0],
  ...place,
});

describe("what a win is worth in the playoffs", () => {
  it.each([
    [3, 1],
    [5, 2],
    [7, 3],
  ] as const)("in a best of %i, the win after %i wins ends it", (bestOf, before) => {
    expect(clinches(series({ bestOf, wins: [before, 0] }), 0)).toBe("series");
    expect(clinches(series({ bestOf, wins: [before - 1, 0] }), 0)).toBeNull();
    expect(clinches(series({ bestOf, wins: [before, 0] }), 1)).toBeNull();
  });

  it("only the final wins the title", () => {
    expect(clinches(series({ round: "final", wins: [1, 1] }), 0)).toBe("title");
    expect(clinches(series({ round: "final", wins: [1, 1] }), 1)).toBe("title");
    expect(clinches(series({ round: "league_final", wins: [0, 1] }), 1)).toBe("series");
  });
});
