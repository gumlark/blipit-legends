import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { summarizeEngineCoverage } from "../merge-engine-coverage.mjs";

test("the engine shard config path is relative to the Vitest root", () => {
  const workflow = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
  const command = workflow.match(/yarn vitest --config (\S+) --root (\S+) run/);
  assert.ok(command, "engine shard Vitest command not found");
  assert.equal(resolve(command[2], command[1]), resolve("packages/engine/vitest.config.ts"));
});

const file = (hits) => ({
  path: "a.ts",
  statementMap: { 0: { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } } },
  fnMap: {},
  branchMap: {},
  s: { 0: hits },
  f: {},
  b: {},
});

test("merges engine shards against the unchanged configured thresholds", () => {
  const { summary, thresholds, failures } = summarizeEngineCoverage([
    { "a.ts": file(1) },
    { "a.ts": file(0) },
  ]);
  assert.deepEqual(thresholds, { lines: 94, functions: 94, branches: 85, statements: 94 });
  assert.equal(summary.statements.covered, 1);
  assert.equal(summary.statements.total, 1);
  assert.deepEqual(failures, []);
});

test("fails merged engine coverage below its configured thresholds", () => {
  const { failures } = summarizeEngineCoverage([{ "a.ts": file(0) }, { "a.ts": file(0) }]);
  assert.deepEqual(failures, [
    "Coverage for lines (0%) does not meet global threshold (94%)",
    "Coverage for statements (0%) does not meet global threshold (94%)",
  ]);
});
