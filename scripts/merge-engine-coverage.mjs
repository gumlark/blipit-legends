/**
 * Merges the engine coverage shards and checks the thresholds in its Vitest config.
 *
 *   node scripts/merge-engine-coverage.mjs .vitest-reports
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  belowThreshold,
  coverageFrom,
  summarize,
  thresholdsFrom,
} from "./merge-broadcast-coverage.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG = path.join(ROOT, "packages/engine/vitest.config.ts");
const KINDS = ["lines", "statements", "functions", "branches"];

export const summarizeEngineCoverage = (reports, config = readFileSync(CONFIG, "utf8")) => {
  const summary = summarize(reports);
  const thresholds = thresholdsFrom(config);
  return { summary, thresholds, failures: belowThreshold(summary, thresholds) };
};

export const mergeEngineCoverage = (directory, config = readFileSync(CONFIG, "utf8")) => {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => path.join(directory, name));
  if (files.length === 0) throw new Error(`No blob reports in ${directory}.`);

  return summarizeEngineCoverage(files.map(coverageFrom), config);
};

const main = (directory) => {
  const { summary, thresholds, failures } = mergeEngineCoverage(directory);
  for (const name of KINDS) {
    const counts = summary[name];
    console.log(
      `${name} ${counts.pct}% (${counts.covered}/${counts.total}), threshold ${thresholds[name]}%`,
    );
  }
  for (const failure of failures) console.error(`ERROR: ${failure}`);
  if (failures.length > 0) process.exitCode = 1;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(path.resolve(process.argv[2] ?? ""));
