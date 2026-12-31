/**
 * Checks the TypeScript files of a commit. The commit hook runs it through lint-staged, after ESLint
 * and Prettier:
 *
 *   node scripts/commit-checks.mjs src/router.tsx packages/scene3d/src/motion/limbs.ts
 *
 * 1. The types of the app and of every package that can notice the change. TypeScript keeps what it
 *    learned in `.cache/types`, so only the first run in a copy of the repository is slow.
 * 2. The tests that import a changed file, directly or not, in the app and in those packages.
 *
 * For a workflow or a script, which no test imports in a way that shows, it runs instead
 *
 *   node scripts/commit-checks.mjs --workflows
 *
 * and that is every test of the workflows and scripts, as `lint` and the unit tests do on GitHub.
 *
 * That is every unit test the change can reach. The integration tests are left to GitHub, where they
 * run in a check that blocks a merge, and the hook says which it left out.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { isIntegration } from "./integration-tests.mjs";
import { withUsers } from "./what-to-check.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/typescript/bin/tsc");

const APP = ".";
const BROWSER_TESTS = "e2e";
/** Sets up the tests of the others, and has none of its own. */
const TEST_SETUP = "packages/testing";

/** The folders whose types a file can break. Those with tests are among them. */
const foldersFor = (file) => {
  const name = file.match(/^packages\/([^/]+)\//)?.[1];
  if (name) return [APP, ...withUsers(name).map((user) => `packages/${user}`)];
  // The broadcast package imports from the app, and so do the browser tests.
  if (file.startsWith("src/")) return [APP, "packages/broadcast", BROWSER_TESTS];
  if (file.startsWith("e2e/") || file === "playwright.config.ts") return [BROWSER_TESTS];
  return [APP];
};

/** What to check for these files, which are relative to the repository. */
export const checksFor = (files) => {
  const types = [...new Set(files.flatMap(foldersFor))].sort();
  return { types, tests: types.filter((folder) => ![BROWSER_TESTS, TEST_SETUP].includes(folder)) };
};

/** Splits test files, relative to the repository, into those to run now and those left to GitHub. */
export const splitTests = (tests) => ({
  now: tests.filter((test) => !isIntegration(test)),
  later: tests.filter(isIntegration),
});

const run = (args, options) =>
  new Promise((resolve) => {
    spawn(process.execPath, args, { stdio: "inherit", ...options })
      .on("error", () => resolve(false))
      .on("exit", (code) => resolve(code === 0));
  });

const checkTypes = async (folders) => {
  const cache = path.join(ROOT, ".cache/types");
  mkdirSync(cache, { recursive: true });
  const results = await Promise.all(
    folders.map((folder) => {
      const kept = path.join(
        cache,
        `${folder === APP ? "app" : path.basename(folder)}.tsbuildinfo`,
      );
      return run([TSC, "--noEmit", "--incremental", "--tsBuildInfoFile", kept, "--pretty"], {
        cwd: path.join(ROOT, folder),
      });
    }),
  );
  return results.every(Boolean);
};

/** Runs in the folder it tests, as Turborepo does, because some tests read files from there. */
const runTests = async (folder, files) => {
  const { createVitest } = await import("vitest/node");
  const vitest = await createVitest("test", {
    config: path.join(ROOT, folder, folder === APP ? "vite.config.ts" : "vitest.config.ts"),
    watch: false,
    related: files.map((file) => path.join(ROOT, file)),
    fileParallelism: true,
    reporters: ["dot"],
    silent: "passed-only",
  });
  try {
    const nameOf = ({ moduleId }) => path.relative(ROOT, moduleId).replaceAll("\\", "/");
    const found = await vitest.getRelevantTestSpecifications();
    const { now, later } = splitTests(found.map(nameOf));
    if (now.length > 0) {
      await vitest.init();
      await vitest.runTestSpecifications(found.filter((test) => now.includes(nameOf(test))));
    }
    if (later.length > 0) {
      console.log(`\nIntegration tests, left to GitHub:\n  ${later.join("\n  ")}`);
    }
    // A file that doesn't even load has no failed tests, but fails itself.
    const failed = vitest.state.getFiles().some(({ result }) => result?.state === "fail");
    return !failed && vitest.state.getUnhandledErrors().length === 0;
  } finally {
    await vitest.close();
  }
};

/** The tests of the workflows and scripts: those in `scripts/ci` run in Node itself, the others in Vitest. */
const checkWorkflows = async () => {
  const folder = path.join(ROOT, "scripts/ci");
  const own = readdirSync(folder).filter((file) => file.endsWith(".test.mjs"));
  const inNode = await run(
    ["--test", "--test-reporter=dot", ...own.map((file) => path.join(folder, file))],
    { cwd: ROOT },
  );
  const vitest = path.join(ROOT, "node_modules/vitest/vitest.mjs");
  const inVitest = await run(
    [vitest, "run", "__tests__", "--exclude=**/*.integration.test.*", "--reporter=dot"],
    { cwd: ROOT },
  );
  return inNode && inVitest;
};

const main = async ([first, ...rest]) => {
  if (first === "--workflows") process.exit((await checkWorkflows()) ? 0 : 1);
  if (first === "--tests-in") process.exit((await runTests(rest[0], rest.slice(1))) ? 0 : 1);

  const files = [first, ...rest].filter(Boolean).map((file) => path.relative(ROOT, file));
  if (files.length === 0) return;
  const { types, tests } = checksFor(files.map((file) => file.replaceAll("\\", "/")));

  console.log(`Types: ${types.join(", ")}`);
  if (!(await checkTypes(types))) {
    process.exitCode = 1;
    return;
  }
  for (const folder of tests) {
    console.log(`\nTests: ${folder === APP ? "the app" : folder}`);
    const passed = await run([import.meta.filename, "--tests-in", folder, ...files], {
      cwd: path.join(ROOT, folder),
    });
    if (!passed) process.exitCode = 1;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
