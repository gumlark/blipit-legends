/** Compare two complete exports from season.ts by league, keeping each club's games together. */
import { type PitchKind } from "@blipit/engine";
import { MAJORS, type Measure, SeasonTally } from "@blipit/engine/testing";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { GameRow } from "./season";

const LEAGUE = 40;
const read = (path: string) => {
  const rows = readFileSync(path, "utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as GameRow);
  const first = rows[0]!;
  assert(first.revision && first.engine && (first.seed - 1) % LEAGUE === 0);
  assert(rows.length >= 2 * LEAGUE && rows.length % LEAGUE === 0, "Expected complete leagues");
  for (const [i, row] of rows.entries()) {
    assert.equal(row.seed, first.seed + i, "Missing or repeated seed");
    assert.equal(row.engine, first.engine);
    assert.equal(row.revision, first.revision);
    const { runs, margins } = row.totals;
    assert.equal(runs.length, 2);
    assert.deepEqual(margins, [Math.abs(runs[0]! - runs[1]!)]);
  }
  return rows;
};

const measures = (rows: GameRow[]) => {
  const tally = new SeasonTally();
  const total = tally.totals();
  const swings = new Map<PitchKind | "all", { swings: number; misses: number; tips: number }>();
  for (const { totals, byPitch } of rows) {
    total.runs.push(...totals.runs);
    total.margins.push(...totals.margins);
    for (const key of ["line", "more", "sums", "thrown", "counts"] as const) {
      const target: Record<string, number> = total[key];
      for (const [name, value] of Object.entries(totals[key]))
        target[name] = (target[name] ?? 0) + value;
    }
    for (const pitch of Object.keys(byPitch) as PitchKind[]) {
      const entry = byPitch[pitch]!;
      for (const kind of [pitch, "all"] as const) {
        const row = swings.get(kind) ?? { swings: 0, misses: 0, tips: 0 };
        row.swings += entry.swings;
        row.misses += entry.misses;
        row.tips += entry.tips;
        swings.set(kind, row);
      }
    }
  }
  const season = tally.sum();
  const values: Record<string, number> = {};
  for (const [key, rate] of Object.entries(season)) values[key] = rate.value;
  values.runSD = season.runs.luck * Math.sqrt(total.runs.length);
  for (const [kind, row] of swings) {
    values["miss/" + kind] = row.misses / row.swings;
    values["swingingStrike/" + kind] = (row.misses + row.tips) / row.swings;
  }
  return { values, swings: Object.fromEntries(swings) };
};

const [beforePath, afterPath] = process.argv.slice(2);
assert(beforePath && afterPath, "Supply two game files in chronological order");
const before = read(beforePath);
const after = read(afterPath);
assert.deepEqual(
  before.map((r) => r.seed),
  after.map((r) => r.seed),
);
const a = measures(before);
const b = measures(after);
const blocks = before.length / LEAGUE;
const without = (rows: GameRow[], block: number) =>
  measures(rows.filter((_, i) => Math.floor(i / LEAGUE) !== block)).values;
const omitted = Array.from({ length: blocks }, (_, i) => ({
  a: without(before, i),
  b: without(after, i),
}));
const results = Object.entries(a.values).map(([metric, base]) => {
  const candidate = b.values[metric]!;
  const deltas = omitted.map((pair) => pair.b[metric]! - pair.a[metric]!);
  const mean = deltas.reduce((x, y) => x + y, 0) / blocks;
  const se = Math.sqrt(
    ((blocks - 1) / blocks) * deltas.reduce((sum, value) => sum + (value - mean) ** 2, 0),
  );
  assert(Number.isFinite(se), "Missing denominator for " + metric);
  const band = MAJORS[metric as Measure];
  const outside = band && (candidate < band.low || candidate > band.high);
  return { metric, base, candidate, change: candidate - base, pairedSE: se, outside };
});
process.stdout.write(
  JSON.stringify(
    {
      start: before[0]!.seed,
      games: before.length,
      blocks,
      revisions: [before[0]!.revision, after[0]!.revision],
      swings: [a.swings, b.swings],
      results,
    },
    null,
    2,
  ) + "\n",
);
