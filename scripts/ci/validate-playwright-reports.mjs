import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { assertReportSet } from "./validate-report-set.mjs";

export const expectedPlaywrightReports = [
  "report-chromium-1.zip",
  "report-chromium-2.zip",
  "report-chromium-3.zip",
  "report-chromium-4.zip",
  "report-webkit-1.zip",
  "report-webkit-2.zip",
  "report-webkit-3.zip",
  "report-webkit-4.zip",
  "report-webkit-5.zip",
  "report-league-1.zip",
  "report-league-2.zip",
];

/** Only there when some tests failed in a part and ran again on another machine. */
const AGAIN = "report-again-1.zip";

/** The leagues don't run on the phones that pull requests leave out (`phones` of what-to-check.mjs). */
export const validatePlaywrightReports = (directory, phones = "all") => {
  const reports = readdirSync(directory).filter((name) => name.endsWith(".zip") && name !== AGAIN);
  const expected = expectedPlaywrightReports.filter(
    (name) => phones !== "extra" || !name.startsWith("report-league-"),
  );
  assertReportSet(reports, expected, "Playwright blob reports");
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    validatePlaywrightReports(process.argv[2] ?? "", process.argv[3]);
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  }
}
