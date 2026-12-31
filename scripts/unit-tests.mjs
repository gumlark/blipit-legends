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
import { pathToFileURL } from "node:url";

import { FOLDERS, runVitest } from "./integration-tests.mjs";

/** Vitest reads this from its own root, so it holds for the app and for a package. */
const INTEGRATION = "**/*.integration.test.{ts,tsx}";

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
    // The other folders still run, so that one round shows every failure.
    if (runVitest(name, args) !== 0) process.exitCode = 1;
  }
}
