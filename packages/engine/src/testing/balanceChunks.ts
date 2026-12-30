import { BalanceReport } from "./balance";
import { add, type Counts } from "./gameGroups";
import type { SeasonTally } from "./majors";
import { doublePlayBounds } from "./turnEvidence";

export type BalanceChunk = Pick<
  BalanceReport,
  "games" | "turns" | "advances" | "pitching" | "touched"
> & {
  revision: string;
  engine: string;
  first: number;
  count: number;
  offset: number;
  totals: ReturnType<SeasonTally["totals"]>;
};

const accumulate = (target: Counts, source: Counts) => {
  for (const [key, n] of Object.entries(source)) {
    if (!Number.isFinite(n) || n < 0) throw new Error("Invalid total for " + key);
    target[key] = (target[key] ?? 0) + n;
  }
};

/** Pool raw counts and score lines. Never average per-chunk rates, estimates or verdicts. */
export const mergeBalance = (
  chunks: BalanceChunk[],
  offset: number,
  expected: number,
): BalanceReport => {
  const report = new BalanceReport();
  const totals = report.tally.totals();
  const sample = chunks.filter((c) => c.offset === offset).sort((a, b) => a.first - b.first);
  let index = 0;
  const ref = chunks[0];
  for (const c of sample) {
    if (!ref || !c.revision || c.revision !== ref.revision || !c.engine || c.engine !== ref.engine)
      throw new Error("Mixed or unidentified builds");
    if (c.first !== index || !Number.isInteger(c.count) || c.count <= 0)
      throw new Error("Gap or overlap at " + index);
    const lines = c.totals;
    if (
      lines.runs.length !== 2 * c.count ||
      lines.margins.length !== c.count ||
      c.games.all?.n !== c.count
    )
      throw new Error("Incomplete exposures at " + index);
    for (const [i, margin] of lines.margins.entries()) {
      if (margin !== Math.abs(lines.runs[2 * i]! - lines.runs[2 * i + 1]!))
        throw new Error("Score and margin differ at " + (index + i));
    }
    totals.runs.push(...lines.runs);
    totals.margins.push(...lines.margins);
    for (const key of ["line", "more", "counts", "thrown", "sums"] as const)
      accumulate(totals[key], lines[key]);
    const evidence = c.turns.twoOutEvidence;
    if (evidence) {
      doublePlayBounds(lines.counts.doublePlays, 2 * c.count, evidence);
      report.tally.twoOuts.add(evidence);
    }
    accumulate(report.touched, c.touched);
    for (const key of ["games", "pitching", "turns", "advances"] as const)
      for (const [label, values] of Object.entries(c[key])) add(report[key], label, values);
    index += c.count;
  }
  if (expected !== index || !index)
    throw new Error("Expected " + expected + " games, read " + index);
  return report;
};
