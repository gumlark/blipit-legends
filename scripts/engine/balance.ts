/*
 * Plays league games, matched and held out, and reports how close they come to the majors.
 * How to run and split it: docs/mlb-balance-followup.md.
 *
 *   npx esbuild scripts/engine/balance.ts --bundle --platform=node \
 *     '--define:import.meta.env={}' --outfile=node_modules/.cache/balance.cjs
 *   BALANCE_GAMES=80 node --experimental-webstorage \
 *     --localstorage-file=node_modules/.cache/balance.storage node_modules/.cache/balance.cjs
 */
import { ENGINE_VERSION } from "@blipit/engine";
import { BalanceReport, outOfRange } from "@blipit/engine/testing";
import { majorsSchedule } from "@feat/gameplay/engineAdapter/majorsSchedule";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const count = Number(process.env.BALANCE_GAMES ?? 0);
const start = Number(process.env.BALANCE_START ?? 0);
const directory = process.env.BALANCE_DIR;
const revision = process.env.BALANCE_REV;
const HOLDOUT = 28000;
const only = process.env.BALANCE_ONLY;

const main = async () => {
  assert(
    Number.isSafeInteger(count) &&
      count > 0 &&
      Number.isSafeInteger(start) &&
      start >= 0 &&
      start + count <= HOLDOUT,
    "Set BALANCE_GAMES to a whole number above 0, within the schedule",
  );
  if (directory && !revision) throw new Error("Set BALANCE_REV to identify this engine revision");
  if (only && only !== "matched" && only !== "holdout") throw new Error("Invalid BALANCE_ONLY");
  const physics = await loadGamePhysics();
  for (const offset of [0, HOLDOUT]) {
    if (only && only !== (offset === 0 ? "matched" : "holdout")) continue;
    const began = Date.now();
    const fixture = majorsSchedule();
    const size = directory ? 40 : count;
    for (let first = start; first < start + count; first += size) {
      const report = new BalanceReport();
      const n = Math.min(size, start + count - first);
      for (let i = 0; i < n; i++) {
        report.play(fixture(first + i + offset), physics);
        if (i % 10 === 0) await new Promise((done) => setTimeout(done));
      }
      const season = report.tally.sum();
      const { advances, turns, games, pitching, touched } = report;
      assert.equal(games.all?.n, n);
      const extra = games.extra?.n ?? 0;
      assert.equal(extra + (games.regulation?.n ?? 0), n);
      assert.equal(extra / n, season.extraInnings.value);
      const plays = ["force", "otherGround", "otherPlay"].reduce(
        (total, key) => total + (turns[key]?.dp ?? 0),
        0,
      );
      assert.equal(plays / (2 * n), season.doublePlays.value);
      const data = {
        revision,
        engine: ENGINE_VERSION,
        offset,
        first,
        count: n,
        advances,
        turns,
        games,
        pitching,
        touched,
      };
      if (directory) {
        const file = join(directory, `balance-${offset}-${first}.json`);
        writeFileSync(file, JSON.stringify({ ...data, totals: report.tally.totals() }), {
          flag: "wx",
        });
      } else {
        const { runs, triples, doublePlays, oneRunGames, winsByFive, extraInnings } = season;
        process.stdout.write(
          JSON.stringify({
            ...data,
            runs,
            triples,
            doublePlays,
            oneRunGames,
            winsByFive,
            extraInnings,
            outside: outOfRange(season, 0),
          }) + "\n",
        );
      }
      process.stdout.write(
        `Offset ${offset}, ${first - start + n}/${count} games in ${Date.now() - began}ms\n`,
      );
    }
  }
};

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : error}
`);
  process.exitCode = 1;
});
