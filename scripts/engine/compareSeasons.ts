/** Compare two complete exports from season.ts by league, keeping each club's games together. */
import { type PitchKind } from "@blipit/engine";
import { MAJORS, type Measure, SeasonTally } from "@blipit/engine/testing";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import type { GameRow } from "./season";

const blockSize = (row: GameRow) => (row.schedule === "unique" ? 80 : 40);
const read = (path: string) => {
  const rows = readFileSync(path, "utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line) as GameRow);
  const first = rows[0]!;
  const LEAGUE = blockSize(first);
  assert(["original", "mixed", "unique"].includes(first.schedule));
  assert(
    rows.every((row) => Boolean(row.detail) === Boolean(first.detail)),
    "Incomplete detail for this revision",
  );
  assert(/^[0-9a-f]{40}$/.test(first.revision) && first.engine && (first.seed - 1) % LEAGUE === 0);
  assert(first.detail, "Expected current detailed exports");
  assert(rows.length >= 2 * LEAGUE && rows.length % LEAGUE === 0, "Expected complete leagues");
  for (const [i, row] of rows.entries()) {
    assert.equal(row.seed, first.seed + i, "Missing or repeated seed");
    assert.equal(row.engine, first.engine);
    assert.equal(row.schedule, first.schedule);
    assert.equal(row.revision, first.revision);
    assert(/^[0-9a-f]{64}$/.test(row.matchup), "No fixture identity");
    const { runs, margins, thrown, sums } = row.totals;
    assert.equal(
      Object.values(thrown).reduce((n, v) => n + v, 0),
      sums.pitches,
    );
    for (const [name, value] of Object.entries(row.byPitch)) {
      assert(value.swings > 0 && value.swings <= (thrown[name as PitchKind] ?? 0));
      assert(value.misses + value.tips + value.fouls <= value.swings);
    }
    assert.equal(runs.length, 2);
    assert.deepEqual(margins, [Math.abs(runs[0]! - runs[1]!)]);
  }
  return rows;
};

const measures = (rows: GameRow[]) => {
  const tally = new SeasonTally();
  const total = tally.totals();
  const swings = new Map<
    PitchKind | "all",
    { swings: number; misses: number; tips: number; fouls: number; checks: number }
  >();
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
        const row = swings.get(kind) ?? { swings: 0, misses: 0, tips: 0, fouls: 0, checks: 0 };
        row.swings += entry.swings;
        row.misses += entry.misses;
        row.tips += entry.tips;
        row.fouls += entry.fouls;
        row.checks += entry.checks;
        swings.set(kind, row);
      }
    }
  }
  const season = tally.sum();
  const values: Record<string, number> = {};
  for (const [key, rate] of Object.entries(season)) values[key] = rate.value;
  values.runSD = season.runs.luck * Math.sqrt(total.runs.length);
  const sum = (key: keyof GameRow["detail"]) =>
    rows.reduce((n, row) => n + Number(row.detail[key]), 0);
  const teams = total.runs.length;
  values.chase = sum("chases") / sum("outside");
  values.hardHit = sum("hardHit") / total.sums.hit;
  values.starterInnings = sum("starterOuts") / (3 * teams);
  values.starterPitches = sum("starterPitches") / teams;
  values.tenStrikeouts = sum("tenStrikeouts") / teams;
  values.tiedAfterEight = sum("tiedAfterEight") / rows.length;
  values.walkOff = sum("walkOff") / rows.length;
  const games = total.margins.length;
  values.meanMargin = total.margins.reduce((a, b) => a + b, 0) / games;
  for (let i = 0; i <= 11; i++)
    values["runs/" + i] = total.runs.filter((n) => Math.min(11, n) === i).length / teams;
  for (let i = 1; i <= 6; i++)
    values["margin/" + i] = total.margins.filter((n) => Math.min(6, n) === i).length / games;
  values.foulPerSwing = swings.get("all")!.fouls / swings.get("all")!.swings;
  for (const [kind, row] of swings) {
    values["miss/" + kind] = row.misses / row.swings;
    values["swingingStrike/" + kind] = (row.misses + row.tips) / row.swings;
  }
  const detail = Object.fromEntries(
    (Object.keys(rows[0]!.detail) as (keyof GameRow["detail"])[]).map((key) => [key, sum(key)]),
  );
  for (const [metric, value] of Object.entries(values))
    assert(Number.isFinite(value), "Missing denominator for " + metric);
  return { values, swings: Object.fromEntries(swings), totals: { ...total, detail } };
};

const [beforePath, afterPath, requested] = process.argv.slice(2);
assert(beforePath && afterPath, "Supply two game files in chronological order");
const subset = (all: GameRow[]) => {
  if (!requested) return all;
  assert(
    all.length === 12160 && all[0]!.seed === 100801 && all[0]!.schedule === "unique",
    "Use complete final exports for the nested reports",
  );
  const count = Number(requested);
  assert([600, 2400, 12148].includes(count), "Unknown prespecified sample");
  return all.slice(0, count);
};
const before = subset(read(beforePath));
const after = subset(read(afterPath));
assert.deepEqual(
  before.map((r) => [r.seed, r.matchup]),
  after.map((r) => [r.seed, r.matchup]),
  "Mismatched seeds or lineups",
);
assert.notEqual(before[0]!.revision, after[0]!.revision, "Expected different revisions");
const a = measures(before);
const b = measures(after);
assert.deepEqual(
  Object.keys(a.values).sort(),
  Object.keys(b.values).sort(),
  "Different pitch samples",
);
assert.equal(Object.keys(a.swings).length, 8, "Expected seven pitches and the total");
assert.equal(before[0]!.schedule, after[0]!.schedule);
const LEAGUE = blockSize(before[0]!);
const blocks = Math.ceil(before.length / LEAGUE);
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
  const change = candidate - base;
  const sensitivity = [Math.min(...deltas), Math.max(...deltas)];
  // Normal approximation for the paired difference across leagues. Small samples are diagnostic.
  const interval95 = [change - 1.96 * se, change + 1.96 * se];
  return { metric, base, candidate, change, pairedSE: se, interval95, sensitivity, outside };
});
process.stdout.write(
  JSON.stringify(
    {
      start: before[0]!.seed,
      games: before.length,
      blocks,
      schedule: before[0]!.schedule,
      gamesPerBlock: LEAGUE,
      engines: [before[0]!.engine, after[0]!.engine],
      totals: [a.totals, b.totals],
      revisions: [before[0]!.revision, after[0]!.revision],
      swings: [a.swings, b.swings],
      results,
    },
    null,
    2,
  ) + "\n",
);
