import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  expectedPlaywrightReports,
  validatePlaywrightReports,
} from "../ci/validate-playwright-reports.mjs";
import { assertReportSet } from "../ci/validate-report-set.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("requires every Playwright shard report and rejects missing or extra blobs", () => {
  assert.equal(expectedPlaywrightReports.length, 11);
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
    writeFileSync(join(directory, "report-again-1.zip"), "blob");
    validatePlaywrightReports(directory);
    // The leagues don't run on the phones that a pull request left out.
    assert.throws(
      () => validatePlaywrightReports(directory, "extra"),
      /unexpected: report-league-/,
    );
    for (const part of [1, 2]) rmSync(join(directory, `report-league-${part}.zip`));
    validatePlaywrightReports(directory, "extra");
    assert.throws(() => validatePlaywrightReports(directory, "all"), /missing: report-league-/);
    rmSync(join(directory, expectedPlaywrightReports[0]));
    assert.throws(
      () => validatePlaywrightReports(directory, "extra"),
      /missing: report-chromium-1\.zip/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
