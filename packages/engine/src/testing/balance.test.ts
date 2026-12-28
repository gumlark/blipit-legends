import { expect, it } from "vitest";

import { BalanceReport } from "./balance";
import { type BalanceChunk, mergeBalance } from "./balanceChunks";
import { gapMetres, rounded } from "./balanceTracks";
import { SeasonTally } from "./majors";
import { testSetup } from "./teams";

it("counts a turn up the next baseline only after the last touch", () => {
  expect(() => new BalanceReport().play(testSetup(1))).toThrow("tracks");
  // Second base is near (0, -38.8) metres. A run past it, a return and a turn to third.
  const track = {
    every: 2,
    from: 0,
    who: ["r"],
    rows: [
      [-400, -3400],
      [0, -3880],
      [400, -4280],
      [0, -3880],
      [-400, -3480],
    ],
  };
  expect(rounded(track, "r", 3, 2)).toBe(true);
  expect(rounded({ ...track, rows: track.rows.slice(0, 4) }, "r", 3, 2)).toBe(false);
  expect(rounded(track, "other", 3, 2)).toBe(false);
  expect(rounded(null, "r", 3, 2)).toBe(false);
  const pickup = {
    type: "fielded",
    n: 1,
    pitchNo: 1,
    by: "r",
    inAir: false,
    effort: "routine",
    tick: 2,
  } as const;
  expect(gapMetres(track, pickup)).toBeCloseTo(Math.sqrt(4 * 4 + 4.8 * 4.8));
  expect(gapMetres(track, { ...pickup, by: "other" })).toBeUndefined();
  expect(gapMetres(null, pickup)).toBeUndefined();
});

it("attributes each completed game and double play once without affecting the seed", () => {
  const report = new BalanceReport();
  const plain = new SeasonTally();
  for (let seed = 1; seed <= 4; seed++) {
    const setup = testSetup(seed, { tracks: true });
    report.play(setup);
    plain.play(setup);
  }
  const games = report.games;
  const total = (keys: string[]) => keys.reduce((n, k) => n + (games[k]?.n ?? 0), 0);
  expect(total(["all"])).toBe(4);
  expect(total(["regulation", "extra"])).toBe(4);
  expect(total(["pen100+", "penUnder100"])).toBe(4);
  expect(total(["SP12+", "SPunder12"])).toBe(4);
  expect(total(["gap5+", "gapUnder5"])).toBe(4);
  expect(total(["adv2+", "advUnder2"])).toBe(4);
  const season = plain.sum();
  expect(report.tally.sum()).toEqual(season);
  expect(games.all?.runs).toBe(season.runs.value * 8);
  expect(games.all?.one).toBe(season.oneRunGames.value * 4);
  expect(games.all?.five).toBe(season.winsByFive.value * 4);
  expect(report.pitching.starter?.arms).toBe(8);
  expect(report.pitching.starter!.runs! + report.pitching.relief!.runs!).toBe(games.all?.runs);
  const dp = (key: string) => report.turns[key]?.dp ?? 0;
  expect(dp("force") + dp("otherGround") + dp("otherPlay")).toBe(season.doublePlays.value * 8);
  const evidence = report.turns.twoOutEvidence;
  const pivots = report.turns.pivotEvidence;
  expect(evidence?.n ?? 0).toBe(season.doublePlays.value * 8);
  expect(pivots?.n ?? 0).toBe(report.turns.force?.pivot ?? 0);
  for (const [row, keys] of [
    [evidence, ["supported", "interveningError", "ambiguousMisplay", "incomplete"]],
    [pivots, ["attempts", "elsewhere", "noRelease", "incomplete", "uncertain"]],
  ] as const) {
    expect(keys.reduce((total, key) => total + (row?.[key] ?? 0), 0)).toBe(row?.n ?? 0);
  }
  expect(report.advances.batterTo3?.n).toBeGreaterThan(0);
  expect(report.touched.second).toBeGreaterThan(0);
  expect(report.touched.third).toBeLessThanOrEqual(report.touched.second);
  expect(report.touched.triples).toBeLessThanOrEqual(season.triples.value * 8);
  for (const row of Object.values(report.advances)) {
    const sum = ["safe", "cut", "returned", "held", "other"].reduce((n, key) => n + row[key]!, 0);
    expect(sum).toBe(row.n);
  }
});

it("pools individual scores and batting opportunities only for a complete set of chunks", () => {
  const plain = new SeasonTally();
  const chunks = [0, 1].map((first) => {
    const report = new BalanceReport();
    const setup = testSetup(first + 5, { tracks: true });
    report.play(setup);
    plain.play(setup);
    const { games, pitching, advances, turns, touched } = report;
    return {
      revision: "same",
      engine: "9",
      offset: 0,
      first,
      count: 1,
      totals: report.tally.totals(),
      games,
      pitching,
      advances,
      turns,
      touched,
    };
  });
  const [a, b] = JSON.parse(JSON.stringify(chunks)) as [BalanceChunk, BalanceChunk];
  const merged = mergeBalance([b, a], 0, 2);
  const sum = merged.tally.sum();
  const expected = plain.sum();
  for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
    expect(sum[key].value).toBeCloseTo(expected[key].value, 8);
    expect(sum[key].luck).toBeCloseTo(expected[key].luck, 8);
  }
  expect(merged.games.all?.n).toBe(2);
  expect(merged.tally.rule911()).toEqual(plain.rule911());
  expect(merged.tally.rule911().unmeasured).toBe(0);
  expect(merged.tally.rule911().raw).toBe(sum.doublePlays.value * 4);
  const older = structuredClone(a);
  delete older.turns.twoOutEvidence;
  // Force a non-empty historical block even if this seed has no pairs.
  older.totals.counts.doublePlays = 3;
  const mixed = mergeBalance([older, b], 0, 2).tally;
  expect(mixed.rule911()).toMatchObject({
    unmeasured: 3,
    teamGames: 4,
    raw: 3 + b.totals.counts.doublePlays,
  });
  expect(mixed.sum().doublePlays.value).toBe((3 + b.totals.counts.doublePlays) / 4);
  expect(merged.touched.second).toBe(a.touched.second + b.touched.second);
  expect(() => mergeBalance([a, b], 28000, 2)).toThrow("Expected");
  expect(() => mergeBalance([a], 0, 2)).toThrow("Expected");
  expect(() => mergeBalance([a, a], 0, 2)).toThrow("overlap");
  expect(() => mergeBalance([b], 0, 2)).toThrow("Gap");
  expect(() => mergeBalance([a, { ...b, revision: "other" }], 0, 2)).toThrow("Mixed");
  expect(() => mergeBalance([a, { ...b, count: 2 }], 0, 3)).toThrow("Incomplete");
  expect(() => mergeBalance([a, { ...b, totals: { ...b.totals, margins: [-1] } }], 0, 2)).toThrow(
    "margin",
  );
});
