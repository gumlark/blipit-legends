/**
 * Runs one part of the integration tests of the app and all packages, for the CI workflow:
 *
 *   node scripts/integration-tests.mjs 1/9
 *   node scripts/integration-tests.mjs 1/9 --changed=HEAD^1   only those that import a changed file
 *
 * An integration test needs several real parts together: whole played games, real physics, measured
 * models, a real database. Its name ends in `.integration.test.ts`. docs/testing.md says when a test
 * is one.
 *
 * Coverage isn't counted here: it is the unit tests' measure. The longest files are listed with
 * their seconds on GitHub in `integration-estimates.json`, which keeps the parts even.
 * `testTimes.ts` uses separate baselines in `integration-seconds.json`. A file that isn't listed
 * counts as a short one, so a new or renamed one still runs.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Where each Vitest configuration runs, and the root from which it matches the names of files. */
export const FOLDERS = {
  app: { cwd: ".", root: "src/" },
  ...Object.fromEntries(
    ["analytics", "broadcast", "engine", "league", "physics", "scene3d"].map((name) => [
      name,
      { cwd: `packages/${name}`, root: `packages/${name}/` },
    ]),
  ),
};

/** What a file that isn't listed is taken for. */
const SHORT = 4;

export const isIntegration = (file) => /\.integration\.test\.tsx?$/.test(file);

/** Every integration test in those folders, relative to the repository. */
export const listFiles = () =>
  Object.values(FOLDERS)
    .map(({ root }) => (root === "src/" ? root : `${root}src/`))
    .flatMap((folder) =>
      readdirSync(path.join(ROOT, folder), { recursive: true }).map((file) =>
        `${folder}${file}`.replaceAll("\\", "/"),
      ),
    )
    .filter(isIntegration)
    .sort();

const readListed = () =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, "integration-estimates.json"), "utf8"));

/** File to seconds. Only the proportions matter. */
export const readSeconds = (files = listFiles()) => {
  const listed = readListed();
  return Object.fromEntries(files.map((file) => [file, listed[file] ?? SHORT]));
};

/** Splits the files into parts that take about as long: the longest first, each to the shortest part. */
export const split = (seconds, count) => {
  const parts = Array.from({ length: count }, () => ({ files: [], total: 0 }));
  const longestFirst = Object.entries(seconds).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
  for (const [file, time] of longestFirst) {
    const part = parts.reduce((least, other) => (other.total < least.total ? other : least));
    part.files.push(file);
    part.total += time;
  }
  return parts.map(({ files }) => files);
};

/** Folder name to what to pass to Vitest there, for each folder that has files in this part. */
export const vitestRuns = ([wanted, ...rest], seconds = readSeconds()) => {
  const [, part, count] = wanted?.match(/^([1-9]\d*)\/([1-9]\d*)$/) ?? [];
  if (!part || Number(part) > Number(count)) throw new Error('Say which part to run, as in "1/9".');
  const files = split(seconds, Number(count))[Number(part) - 1];
  return Object.fromEntries(
    Object.entries(FOLDERS)
      .map(([name, { root }]) => [
        name,
        files.filter((file) => file.startsWith(root)).map((file) => file.slice(root.length)),
      ])
      .filter(([, own]) => own.length > 0)
      .map(([name, own]) => [name, ["run", ...own, ...rest]]),
  );
};

/** Names the slowest files, and on GitHub fails one that takes too long. */
const TIMES = `--reporter=${path.join(import.meta.dirname, "testTimes.ts")}`;

/** Runs Vitest in that folder and gives its exit code. */
export const runVitest = (name, args) => {
  // Vitest drops its own reporter once another one is asked for.
  const reporters = args.some((argument) => argument.startsWith("--reporter"))
    ? [TIMES]
    : ["--reporter=default", TIMES];
  return spawnSync(
    process.execPath,
    [path.join(ROOT, "node_modules/vitest/vitest.mjs"), ...args, ...reporters],
    { cwd: path.join(ROOT, FOLDERS[name].cwd), stdio: "inherit" },
  ).status;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, args] of Object.entries(vitestRuns(process.argv.slice(2)))) {
    console.log(`\nIntegration tests: ${name}`);
    // The other folders still run, so that one round shows every failure.
    if (runVitest(name, args) !== 0) process.exitCode = 1;
  }
}
