import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  belowThreshold,
  expectedCoverageReports,
  parseBlob,
  summarize,
  thresholdsFrom,
} from "../merge-broadcast-coverage.mjs";
import { assertReportSet } from "../ci/validate-report-set.mjs";
import {
  expectedPlaywrightReports,
  validatePlaywrightReports,
} from "../ci/validate-playwright-reports.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

const file = (hits) => ({
  path: "a.ts",
  statementMap: { 0: { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } } },
  fnMap: {},
  branchMap: {},
  s: { 0: hits },
  f: {},
  b: {},
});

test("reads the broadcast thresholds from the Vitest config", () => {
  const source = readFileSync(join(root, "packages/broadcast/vitest.config.ts"), "utf8");
  assert.deepEqual(thresholdsFrom(source), {
    lines: 85,
    functions: 90,
    branches: 80,
    statements: 85,
  });
});

test("adds hit counts from two shards", () => {
  const summary = summarize([{ "a.ts": file(0) }, { "a.ts": file(2) }]);
  assert.equal(summary.statements.covered, 1);
  assert.equal(summary.statements.total, 1);
  assert.equal(summary.statements.pct, 100);
  assert.deepEqual(belowThreshold(summary, { statements: 100 }), []);
  assert.deepEqual(
    belowThreshold({ ...summary, statements: { ...summary.statements, pct: 50 } }, { statements: 85 }),
    ["Coverage for statements (50%) does not meet global threshold (85%)"],
  );
});

test("reads a flatted blob report", () => {
  const text =
    '[["1","2","3","4","5",1],"3.2.4",[],[],[],{"a.ts":"6"},{"s":"7","statementMap":"8","f":"9","b":"10"},{"0":1},{"0":"11"},{"0":0},{"0":"12"},{"start":"13"},[0,1],{"line":1}]';
  const coverage = parseBlob(text)[4];
  assert.equal(coverage["a.ts"].s[0], 1);
  assert.deepEqual(coverage["a.ts"].b[0], [0, 1]);
  assert.equal(coverage["a.ts"].statementMap[0].start.line, 1);
});

test("requires every expected broadcast shard report and rejects extras", () => {
  assert.equal(expectedCoverageReports.length, 13);
  assertReportSet(expectedCoverageReports, expectedCoverageReports, "broadcast coverage reports");
  assert.throws(
    () => assertReportSet(expectedCoverageReports.slice(1), expectedCoverageReports, "coverage"),
    /missing: coverage-0\.json/,
  );
  assert.throws(
    () =>
      assertReportSet(
        [...expectedCoverageReports, "unexpected.json"],
        expectedCoverageReports,
        "coverage",
      ),
    /unexpected: unexpected\.json/,
  );
  assert.throws(
    () =>
      assertReportSet(
        [...expectedCoverageReports, expectedCoverageReports[0]],
        expectedCoverageReports,
        "coverage",
      ),
    /duplicate report names/,
  );
});

test("requires every Playwright shard report and rejects missing or extra blobs", () => {
  assert.equal(expectedPlaywrightReports.length, 9);
  assertReportSet(expectedPlaywrightReports, expectedPlaywrightReports, "Playwright blob reports");
  assert.throws(
    () =>
      assertReportSet(
        expectedPlaywrightReports.slice(1),
        expectedPlaywrightReports,
        "Playwright blob reports",
      ),
    /missing: report-chromium-1\.zip/,
  );
  assert.throws(
    () =>
      assertReportSet(
        [...expectedPlaywrightReports, "report-extra.zip"],
        expectedPlaywrightReports,
        "Playwright blob reports",
      ),
    /unexpected: report-extra\.zip/,
  );
});

test("Playwright report validation checks the downloaded directory before merging", () => {
  const directory = mkdtempSync(join(tmpdir(), "playwright-reports-"));
  try {
    for (const name of expectedPlaywrightReports) writeFileSync(join(directory, name), "blob");
    validatePlaywrightReports(directory);
    rmSync(join(directory, expectedPlaywrightReports[0]));
    assert.throws(() => validatePlaywrightReports(directory), /missing: report-chromium-1\.zip/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
