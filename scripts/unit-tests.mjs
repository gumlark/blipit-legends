/**
 * Runs the unit tests of the app and all packages, one after another, on one machine:
 *
 *   node scripts/unit-tests.mjs                 every unit test
 *   node scripts/unit-tests.mjs scene3d engine  only those folders
 *   node scripts/unit-tests.mjs --count app     the coverage of a folder, held to its own limits
 *
 * Anything that starts with a dash goes to Vitest. The integration tests (`*.integration.test.ts`)
 * run apart: `integration-tests.mjs`.
 *
 * `--count` is for master. The limits in each Vitest configuration hold for unit and integration
 * tests together, so it runs both, but for the longest files, which take over half as long again when
 * they are counted.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { FOLDERS, isLong } from "./integration-tests.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Vitest reads this from its own root, so it holds for the app and for a package. */
const INTEGRATION = "**/*.integration.test.{ts,tsx}";

const readLong = () =>
  Object.entries(
    JSON.parse(readFileSync(path.join(import.meta.dirname, "integration-seconds.json"), "utf8")),
  )
    .filter(([file, seconds]) => isLong(file, seconds))
    .map(([file]) => file);

/** Names the slowest files, and fails one that takes too long. */
const SLOW = `--reporter=${path.join(import.meta.dirname, "slowUnitTests.ts")}`;

/** Folder name to what to pass to Vitest there. */
export const vitestRuns = (args, long = readLong()) => {
  const names = args.filter((argument) => !argument.startsWith("-"));
  const unknown = names.find((name) => !(name in FOLDERS));
  if (unknown) throw new Error(`There are no unit tests for "${unknown}".`);
  const counts = args.includes("--count");
  const rest = args.filter((argument) => argument.startsWith("-") && argument !== "--count");
  return Object.fromEntries(
    (names.length > 0 ? names : Object.keys(FOLDERS)).map((name) => {
      const { root } = FOLDERS[name];
      const left = counts
        ? long.filter((file) => file.startsWith(root)).map((file) => file.slice(root.length))
        : [INTEGRATION];
      const excluded = left.map((file) => `--exclude=${file}`);
      return [name, ["run", ...(counts ? ["--coverage"] : []), ...excluded, ...rest]];
    }),
  );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, args] of Object.entries(vitestRuns(process.argv.slice(2)))) {
    console.log(`\nUnit tests: ${name}`);
    const vitest = path.join(ROOT, "node_modules/vitest/vitest.mjs");
    const cwd = path.join(ROOT, FOLDERS[name].cwd);
    // Vitest drops its own reporter once another one is asked for.
    const reporters = args.some((argument) => argument.startsWith("--reporter"))
      ? [SLOW]
      : ["--reporter=default", SLOW];
    const { status } = spawnSync(process.execPath, [vitest, ...args, ...reporters], {
      cwd,
      stdio: "inherit",
    });
    // The other folders still run, so that one round shows every failure.
    if (status !== 0) process.exitCode = 1;
  }
}
