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
];

export const validatePlaywrightReports = (directory) => {
  const reports = readdirSync(directory).filter((name) => name.endsWith(".zip"));
  assertReportSet(reports, expectedPlaywrightReports, "Playwright blob reports");
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    validatePlaywrightReports(process.argv[2] ?? "");
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exitCode = 1;
  }
}
