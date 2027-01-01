import { describe, expect, it, vi } from "vitest";

import type { BatterLine } from "../contract";
import { startRunning } from "../save";
import { createGame } from "../steps";
import { MAJORS, outOfRange, type Season, seasonTable, SeasonTally } from "./majors";
import { playGame } from "./run";
import { testSetup } from "./teams";

vi.mock("./run", () => ({ playGame: vi.fn() }));

describe("adding games up", () => {
  const none: BatterLine = {
    ...{ pa: 0, ab: 0, r: 0, h: 0, doubles: 0, triples: 0, hr: 0, rbi: 0, bb: 0, ibb: 0 },
    ...{ hbp: 0, so: 0, sb: 0, cs: 0, sf: 0, sh: 0 },
  };
  /** A game that is over, with these lines in the books of the two teams. */
  const finished = (away: Partial<BatterLine>[], home: Partial<BatterLine>[]) => {
    const running = startRunning(createGame(testSetup(1)));
    for (const [side, lines] of [away, home].entries())
      running.book.teams[side]!.batters = Object.fromEntries(
        lines.map((line, i) => [`${side}-${i}`, { ...none, ...line }]),
      );
    return running;
  };

  it("counts both teams in each game and weights rates by opportunities", () => {
    vi.mocked(playGame)
      .mockReturnValueOnce(
        finished(
          [
            { pa: 4, ab: 3, h: 1, bb: 1 },
            { pa: 5, ab: 5, so: 2 },
          ],
          [],
        ),
      )
      .mockReturnValueOnce(finished([{ pa: 1, ab: 1, so: 1 }], [{ pa: 10, ab: 8, h: 4, bb: 2 }]));
    const tally = new SeasonTally();
    tally.play(testSetup(1));
    tally.play(testSetup(2));
    const season = tally.sum();
    expect(season.plateAppearances.value).toBe(20 / 4);
    expect(season.hits.value).toBe(5 / 4);
    expect(season.walksPerGame.value).toBe(3 / 4);
    expect(season.strikeoutsPerGame.value).toBe(3 / 4);
    expect(season.walks.value).toBe(3 / 20);
    expect(season.strikeouts.value).toBe(3 / 20);
  });
});

describe("the ranges of the majors", () => {
  it("is out of range when a number moves too far, and says which", () => {
    const real = Object.fromEntries(
      Object.entries(MAJORS).map(([name, { majors }]) => [name, { value: majors, luck: 0.001 }]),
    ) as Season;
    expect(outOfRange(real)).toEqual([]);
    const wild = { ...real, walks: { value: 0.12, luck: 0.001 } };
    expect(outOfRange(wild)).toEqual(["walks .120, not .082 to .095"]);
    expect(outOfRange({ ...wild, walks: { value: 0.12, luck: 0.02 } })).toEqual([]);
    const report = seasonTable({ wild });
    expect(report).toContain("| walks | .089 | .084 | .082 to .095 | .120 (out) |");
    expect(report).toContain("| triples | .140 | .138 |");
    expect(report).toContain("| runs | 4.48 | 4.44 |");
    expect(report).toContain("| oneRunGames | .275 | .283 |");
    expect(report).toContain("| fourSeamSpeed | 94.70 | — |");
  });
});
