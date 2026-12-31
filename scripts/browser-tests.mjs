/**
 * Runs one part of the browser tests, for the Playwright E2E workflow:
 *
 *   node scripts/browser-tests.mjs 1/3 --project=desktop --project=pixel-7
 *
 * Playwright's own `--shard` cuts the list of tests into blocks, so one part gets all the tests
 * that play games and takes almost twice as long as another. This deals the tests out one by one
 * instead, like cards. Everything after the part goes to Playwright. Tests that must run one after
 * the other (`mode: "serial"`) would be separated, so they can't be used here.
 *
 * GitHub's machines differ by more than two times. With FAILED_LIST set, a few tests that fail a
 * part are written to that file and don't fail it. The workflow then runs only those, each once,
 * on another machine, where they decide:
 *
 *   node scripts/browser-tests.mjs again failed/*.txt
 */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SPECS = path.resolve(import.meta.dirname, "../e2e/tests");

/** What separates the names in one line of a Playwright test list. */
const BETWEEN = " › ";

/** With more failures than this in one part, a slow machine isn't the likely cause. */
const MOST_FAILURES = 15;

/** The tests of Playwright's JSON report as lines of a test list: all, or those with a status. */
export const listTests = ({ suites }, only) => {
  const lines = [];
  const visit = (suite, names) => {
    for (const { title, file, tests } of suite.specs ?? [])
      for (const { projectName, status } of tests) {
        if (only && status !== only) continue;
        const line = [`[${projectName}]`, file, ...names, title];
        // Playwright would look for another test, and this one would never run.
        if (line.some((name) => /[›\n]/.test(name) || name !== name.trim()))
          throw new Error(`Playwright can't find a test by this name: ${line.join(BETWEEN)}`);
        lines.push(line.join(BETWEEN));
      }
    // Playwright leaves a group without a name out of the names of its tests.
    for (const inner of suite.suites ?? [])
      visit(inner, inner.title ? [...names, inner.title] : names);
  };
  for (const file of suites) visit(file, []);
  return lines.sort();
};

/** One part of the tests, by "1/3". */
export const deal = (lines, part) => {
  const [, number, count] = part?.match(/^([1-9]\d*)\/([1-9]\d*)$/) ?? [];
  if (!number || Number(number) > Number(count)) throw new Error('Say which part to run: "1/3".');
  return lines.filter((_, i) => i % Number(count) === Number(number) - 1);
};

/** The tests that another machine may try, or none when the failure is no matter of a few tests. */
export const toTryAgain = (report) => {
  const failed = listTests(report, "unexpected");
  return report.errors.length === 0 && failed.length <= MOST_FAILURES ? failed : [];
};

const findTests = (args) => {
  const report = execFileSync("npx", ["playwright", "test", "--list", "--reporter=json", ...args], {
    encoding: "utf8",
    maxBuffer: 1e9,
    stdio: ["ignore", "pipe", "inherit"],
  });
  return listTests(JSON.parse(report));
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [part, ...rest] = process.argv.slice(2);
  const again = part === "again";
  const failedList = again ? undefined : process.env.FAILED_LIST;
  // Three tries in all, as Playwright does by itself where nothing runs again elsewhere.
  const args = again ? ["--retries=0", "--workers=2"] : rest;
  if (failedList) args.push("--retries=1");
  const tests = again
    ? rest
        .flatMap((file) => readFileSync(file, "utf8").split("\n"))
        .filter(Boolean)
        .sort()
    : deal(findTests(args), part);
  if (tests.length === 0) throw new Error("There are no tests in this part.");
  const folder = mkdtempSync(path.join(tmpdir(), "browser-tests-"));
  const list = path.join(folder, "tests.txt");
  writeFileSync(list, tests.join("\n"));
  const partArgs = [`--test-list=${list}`, ...args];
  // Playwright passes over a line that it can't find, and that test would never run.
  if (findTests(partArgs).join("\n") !== tests.join("\n"))
    throw new Error("Playwright finds other tests than the ones in this part.");
  for (const file of new Set(tests.map((line) => line.split(BETWEEN)[1])))
    if (/["']serial["']/.test(readFileSync(path.join(SPECS, file), "utf8")))
      throw new Error(`${file} has tests that must stay together, and the parts separate them.`);
  // Also when nothing fails: a run keeps the list of an earlier try until there is a newer one.
  if (failedList) {
    mkdirSync(path.dirname(failedList), { recursive: true });
    writeFileSync(failedList, "");
  }
  const results = path.join(folder, "results.json");
  const { status } = spawnSync("npx", ["playwright", "test", ...partArgs], {
    stdio: "inherit",
    env: failedList ? { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: results } : process.env,
  });
  process.exitCode = status ?? 1;
  // 1 is for failed tests. Anything else, such as a stopped run, has no complete results.
  if (failedList && status === 1) {
    const failed = toTryAgain(JSON.parse(readFileSync(results, "utf8")));
    if (failed.length > 0) {
      writeFileSync(failedList, failed.join("\n"));
      for (const test of failed)
        console.log(`::warning title=Failed twice, runs again on another machine::${test}`);
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "failed=true\n");
      process.exitCode = 0;
    }
  }
}
