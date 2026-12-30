/**
 * Reads Vitest blob reports, adds up their coverage and holds it to limits, for
 * merge-engine-coverage.mjs.
 *
 * Each report already holds Istanbul counts for every file. They are merged with
 * istanbul-lib-coverage 3.2.2, the same library Vitest 3.2.4 uses, copied under
 * scripts/vendor so that the job does not install the workspace.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { createCoverageMap } = require("./vendor/istanbul-lib-coverage");

const KINDS = ["lines", "statements", "functions", "branches"];

// Vitest writes blob reports with flatted (ISC, (c) 2020-present Andrea Giammarchi).
const { parse: parseJson } = JSON;
const object = "object";
const ignore = {};
const noop = (_, value) => value;
const primitives = (value) => (value instanceof String ? String(value) : value);
const Primitives = (_, value) => (typeof value === "string" ? new String(value) : value);

const revive = (input, parsed, output, reviveValue) => {
  const lazy = [];
  for (const key of Object.keys(output)) {
    const value = output[key];
    if (value instanceof String) {
      const next = input[value];
      if (typeof next === object && next && !parsed.has(next)) {
        parsed.add(next);
        output[key] = ignore;
        lazy.push({ key, args: [input, parsed, next, reviveValue] });
      } else output[key] = reviveValue.call(output, key, next);
    } else if (output[key] !== ignore) output[key] = reviveValue.call(output, key, value);
  }
  for (const { key, args } of lazy) output[key] = reviveValue.call(output, key, revive(...args));
  return output;
};

/** @param {string} text */
export const parseBlob = (text) => {
  const input = parseJson(text, Primitives).map(primitives);
  const value = input[0];
  const revived = typeof value === object && value ? revive(input, new Set(), value, noop) : value;
  return noop.call({ "": revived }, "", revived);
};

/** @param {string} source */
export const thresholdsFrom = (source) => {
  const found = source.match(
    /thresholds:\s*\{\s*lines:\s*(\d+),\s*functions:\s*(\d+),\s*branches:\s*(\d+),\s*statements:\s*(\d+),?\s*\}/,
  );
  if (!found) throw new Error("Could not read coverage thresholds from the Vitest config.");
  const [, lines, functions, branches, statements] = found;
  return {
    lines: Number(lines),
    functions: Number(functions),
    branches: Number(branches),
    statements: Number(statements),
  };
};

/** @param {Record<string, object>[]} reports */
export const summarize = (reports) => {
  if (reports.length === 0) throw new Error("There are no coverage reports to merge.");
  const map = createCoverageMap({});
  for (const report of reports) map.merge(report);
  const summary = map.getCoverageSummary();
  return Object.fromEntries(
    KINDS.map((name) => [
      name,
      { total: summary[name].total, covered: summary[name].covered, pct: summary[name].pct },
    ]),
  );
};

/**
 * @param {Record<string, { pct: number }>} summary
 * @param {Record<string, number>} thresholds
 */
export const belowThreshold = (summary, thresholds) =>
  Object.entries(thresholds).flatMap(([name, threshold]) => {
    const actual = summary[name];
    if (!actual) throw new Error(`Coverage has no ${name} total.`);
    return actual.pct < threshold
      ? [`Coverage for ${name} (${actual.pct}%) does not meet global threshold (${threshold}%)`]
      : [];
  });

export const coverageFrom = (file) => {
  const report = parseBlob(readFileSync(file, "utf8"));
  if (!report?.[4] || typeof report[4] !== "object")
    throw new Error(`${file} is not a Vitest blob report.`);
  return report[4];
};
