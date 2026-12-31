/**
 * Runs the unit tests of the app and all packages, one after another, on one machine:
 *
 *   node scripts/unit-tests.mjs                 every unit test
 *   node scripts/unit-tests.mjs scene3d engine  only those folders
 *   node scripts/unit-tests.mjs --coverage      also count the coverage, held to each folder's limits
 *
 * Anything that starts with a dash goes to Vitest. The integration tests (`*.integration.test.ts`)
 * run apart: `integration-tests.mjs`. They have no part in the coverage, which says how much of the
 * code the unit tests reach.
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { FOLDERS } from "./integration-tests.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Vitest reads this from its own root, so it holds for the app and for a package. */
const INTEGRATION = "**/*.integration.test.{ts,tsx}";

/** Names the slowest files, and fails one that takes too long. */
const SLOW = `--reporter=${path.join(import.meta.dirname, "slowUnitTests.ts")}`;

/** Folder name to what to pass to Vitest there. */
export const vitestRuns = (args) => {
  const names = args.filter((argument) => !argument.startsWith("-"));
  const unknown = names.find((name) => !(name in FOLDERS));
  if (unknown) throw new Error(`There are no unit tests for "${unknown}".`);
  const options = args.filter((argument) => argument.startsWith("-"));
  return Object.fromEntries(
    (names.length > 0 ? names : Object.keys(FOLDERS)).map((name) => [
      name,
      ["run", `--exclude=${INTEGRATION}`, ...options],
    ]),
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
