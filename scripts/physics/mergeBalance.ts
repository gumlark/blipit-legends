/** yarn tsx scripts/physics/mergeBalance.ts <directory> <games per group> [--json] */
import { type BalanceChunk, mergeBalance, outOfRange, seasonTable } from "@blipit/engine/testing";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [folder, size, option] = process.argv.slice(2);
const expected = Number(size);
if (!folder || !Number.isSafeInteger(expected) || expected < 1 || expected > 28000)
  throw new Error("Supply a chunk directory and a positive game count per group up to 28000");

const chunks = readdirSync(folder)
  .filter((file) => /^balance-\d+-\d+\.json$/.test(file))
  .map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")) as BalanceChunk);
if (chunks.some((c) => c.offset !== 0 && c.offset !== 28000)) throw new Error("Unexpected offset");
const group = (offset: number) => {
  const report = mergeBalance(chunks, offset, expected);
  const { games, turns, pitching, advances, touched, tally } = report;
  const season = tally.sum();
  const totals = tally.totals();
  const exposure = {
    games: expected,
    teamLines: 2 * expected,
    pa: totals.line.pa,
    pitches: totals.sums.pitches,
  };
  const strict = outOfRange(season, 0);
  const check = outOfRange(season, expected >= 1000 ? 1 : 3);
  return {
    exposure,
    season,
    strict,
    check,
    games,
    turns,
    pitching,
    advances,
    touched,
    ...(process.env.RULE_911 === "1" && { rule911: tally.rule911() }),
  };
};
const matched = group(0);
const holdout = group(28000);
const { revision, engine } = chunks[0]!;
if (option === "--json") {
  process.stdout.write(JSON.stringify({ revision, engine, matched, holdout }) + "\n");
} else {
  process.stdout.write(`Engine ${engine} (${revision}), ${expected} games in each group\n`);
  process.stdout.write(seasonTable({ matched: matched.season, holdout: holdout.season }) + "\n");
  for (const [name, g] of Object.entries({ matched, holdout })) {
    process.stdout.write(`${name} check ${g.check.length ? "failed" : "passed"}\n`);
    if (g.rule911) process.stdout.write("  Rule 9.11 " + JSON.stringify(g.rule911) + "\n");
    for (const row of g.check) process.stdout.write(`  ${row}\n`);
  }
}
