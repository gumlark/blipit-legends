/**
 * Runs one part of the integration tests of the app and all packages, for the CI workflow:
 *
 *   node scripts/integration-tests.mjs 1/9
 *   node scripts/integration-tests.mjs 1/9 --changed=HEAD^1   only those that import a changed file
 *   node scripts/integration-tests.mjs 1/9 --long             only the longest, for master, which runs
 *                                                             the others to count their coverage
 *
 * An integration test needs several real parts together: whole played games, real physics, measured
 * models, a real database. Its name ends in `.integration.test.ts`. docs/testing.md says when a test
 * is one.
 *
 * Coverage isn't counted here, since it makes a whole game take over half as long again. The longest
 * files are listed with their seconds in `integration-seconds.json`, which keeps the parts even. A file
 * that isn't listed counts as a short one, so a new or renamed one still runs.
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

/**
 * The app's and broadcast's files from this many seconds on are left out when coverage is counted.
 * They film and play whole games, which counting makes half as long again.
 */
const LONG = 30;

/** Whether master runs the file without counting its coverage. */
export const isLong = (file, seconds) =>
  /^(src|packages\/broadcast)\//.test(file) && seconds >= LONG;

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
  JSON.parse(readFileSync(path.join(import.meta.dirname, "integration-seconds.json"), "utf8"));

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
  const chosen = rest.includes("--long")
    ? Object.fromEntries(Object.entries(seconds).filter(([file, time]) => isLong(file, time)))
    : seconds;
  const files = split(chosen, Number(count))[Number(part) - 1];
  const others = rest.filter((argument) => argument !== "--long");
  return Object.fromEntries(
    Object.entries(FOLDERS)
      .map(([name, { root }]) => [
        name,
        files.filter((file) => file.startsWith(root)).map((file) => file.slice(root.length)),
      ])
      .filter(([, own]) => own.length > 0)
      .map(([name, own]) => [name, ["run", ...own, ...others]]),
  );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, args] of Object.entries(vitestRuns(process.argv.slice(2)))) {
    console.log(`\nIntegration tests: ${name}`);
    const vitest = path.join(ROOT, "node_modules/vitest/vitest.mjs");
    const cwd = path.join(ROOT, FOLDERS[name].cwd);
    const { status } = spawnSync(process.execPath, [vitest, ...args], { cwd, stdio: "inherit" });
    // The other folders still run, so that one round shows every failure.
    if (status !== 0) process.exitCode = 1;
  }
}
