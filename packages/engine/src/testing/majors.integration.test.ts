import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import {
  MAJORS,
  outOfRange,
  type Season,
  seasonTable,
  SeasonTally,
  TEAM_KINDS,
  testSetup,
} from "./index";

/**
 * `ENGINE_GAMES=1500` measures closely and prints the table. Fewer games leave more to luck, which
 * the check allows for. Real league teams are measured the same way in the app, in
 * `engineAdapter/majors.integration.test.ts`.
 */
const GAMES = Number(process.env.ENGINE_GAMES ?? 60);

describe("a season of games", () => {
  const seasons: Record<string, Season> = {};
  it.each([
    ["average", 8],
    ["generated", TEAM_KINDS.generated],
  ] as const)(
    "between %s teams has the numbers of the majors",
    async (kind, spread) => {
      const tally = new SeasonTally();
      for (let seed = 1; seed <= GAMES; seed++) {
        await takeTurn();
        tally.play(testSetup(seed, { spread }));
      }
      seasons[kind] = tally.sum();
      if (GAMES >= 1000) process.stdout.write(`${seasonTable(seasons)}\n`);
      expect(outOfRange(seasons[kind], GAMES >= 1000 ? 1 : 3)).toEqual([]);
    },
    60_000 + GAMES * 3000,
  );

  it("counts both teams in each game and weights rates by opportunities", () => {
    const tally = new SeasonTally();
    const totals = { pa: 0, h: 0, bb: 0, so: 0 };
    for (const seed of [3, 17]) {
      const { book } = tally.play(testSetup(seed));
      for (const team of book.teams) {
        for (const batter of Object.values(team.batters)) {
          totals.pa += batter.pa;
          totals.h += batter.h;
          totals.bb += batter.bb;
          totals.so += batter.so;
        }
      }
    }
    const season = tally.sum();
    expect(season.plateAppearances.value).toBe(totals.pa / 4);
    expect(season.hits.value).toBe(totals.h / 4);
    expect(season.walksPerGame.value).toBe(totals.bb / 4);
    expect(season.strikeoutsPerGame.value).toBe(totals.so / 4);
    expect(season.walks.value).toBe(totals.bb / totals.pa);
    expect(season.strikeouts.value).toBe(totals.so / totals.pa);
  });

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
