/**
 * Tells a workflow which checks a pull request needs, from the files it changes. Run it from the
 * checked-out merge commit, with at least two commits of history. When in doubt, and on every push
 * to master, everything runs.
 *
 * There are two exceptions. The cut of a release from a commit that has passed everything: then
 * `node scripts/release.ts passed-on` has named that commit in PASSED_ON, and nothing runs again. And
 * a merge of files that have passed in their pull request: then `node scripts/release.ts tested-in`
 * has named its commit in TESTED_IN, and only what the pull request left out runs.
 *
 * It prints these outputs. The workflows skip a check only when told to, so if one were missing,
 * the check would run.
 * - docs-only: "true" when there is nothing to test or build.
 * - packages: the packages whose types to check, as arguments for `yarn packages:typecheck`: those that changed and
 *   those that use them. "none" for none.
 * - unit: "all" when the unit tests run, of the app and all packages, or "none".
 * - integration: which integration tests run: "all", "changed" (those that import, directly or not, a
 *   file that changed) or "none".
 * - browser: "true" when the browser tests run.
 * - phones: "extra" when they run only on the phones that pull requests leave out, or else "all".
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Documents that a unit test reads. `src/__tests__/what-to-check.test.ts` checks this list. */
const READ_BY_TESTS = ["docs/broadcast/assets.md"];

/** Describes a package or the help site, and is no part of what they build. */
const ABOUT_A_PACKAGE = /^(packages\/[^/]+|help-site)\/(README\.md|docs\/.+\.md)$/;

/** Any other Markdown in here is part of the app, the help site or a test. */
const IN_THE_APP = /^(src|packages|public|help-site)\//;

const DOCUMENT_FOLDERS =
  /^(docs|_bmad|_bmad-output|\.agents|\.claude|\.github\/(agents|docs|instructions))\//;

/** The forms for bug reports and ideas. A unit test checks that the app's links fit them. */
const REPORT_FORM = /^\.github\/ISSUE_TEMPLATE\//;

/** Runs in its own unit tests only, so nothing else ever sees it. */
const UNIT_TEST = /\.test\.tsx?$/;
const PACKAGE_TEST = /\.test\.ts$|^packages\/[^/]+\/vitest\.(config|setup)\.ts$/;

/** Shared by unit tests, also by those of the app and of other packages. */
const TEST_HELPER = /\.testHelper\.ts$/;

/**
 * An integration test sees these only by importing them, so Vitest can tell which tests a change
 * reaches. Anything else, such as a recording, may be read from the disk.
 */
const FOLLOWED = /^(src|packages\/[^/]+\/src)\/.+\.tsx?$/;

/** Set up every test, without being imported by any. */
const TEST_SETUP = /^(src\/test\/(setup\.ts|helpers\/takeTurn\.ts)|packages\/testing\/)/;

const FOLDER = path.resolve(import.meta.dirname, "../packages");

/** Folder name to package.json. */
const MANIFESTS = Object.fromEntries(
  readdirSync(FOLDER)
    .map((folder) => [folder, path.join(FOLDER, folder, "package.json")])
    .filter(([, file]) => existsSync(file))
    .map(([folder, file]) => [folder, JSON.parse(readFileSync(file, "utf8"))]),
);
const PACKAGES = Object.keys(MANIFESTS);

/**
 * A package and all that use it, directly or not. Turborepo's own `...name` can't tell this: the
 * app uses every package, and to Turborepo every package also depends on the app's folder.
 */
export const withUsers = (name, manifests = MANIFESTS) => {
  const found = new Set([name]);
  for (const used of found) {
    for (const [folder, { dependencies, devDependencies }] of Object.entries(manifests)) {
      if (manifests[used].name in { ...dependencies, ...devDependencies }) found.add(folder);
    }
  }
  return [...found];
};

export const isDocument = (file) =>
  (!IN_THE_APP.test(file) || ABOUT_A_PACKAGE.test(file)) &&
  !READ_BY_TESTS.includes(file) &&
  !REPORT_FORM.test(file) &&
  (file.endsWith(".md") || DOCUMENT_FOLDERS.test(file));

const NOTHING = {
  docsOnly: true,
  packages: [],
  unit: "none",
  integration: "none",
  browser: false,
};
const EVERYTHING = { packages: PACKAGES, unit: "all", browser: true };

const integrationFor = (file) => {
  if (/^(e2e|help-site)\//.test(file) || REPORT_FORM.test(file) || isDocument(file)) return "none";
  return FOLLOWED.test(file) && !TEST_SETUP.test(file) ? "changed" : "all";
};

/** What one file calls for. A package never imports the app, but the app uses every package. */
const checksFor = (file) => {
  if (isDocument(file)) return { packages: [], unit: "none", browser: false };

  const name = file.match(/^packages\/([^/]+)\//)?.[1];
  // A package that is gone can't be checked by itself.
  if (name && !PACKAGES.includes(name)) return EVERYTHING;
  if (name && PACKAGE_TEST.test(file)) return { packages: [name], unit: "all", browser: false };
  if (name) {
    return { packages: withUsers(name), unit: "all", browser: !TEST_HELPER.test(file) };
  }

  if (REPORT_FORM.test(file)) return { packages: [], unit: "all", browser: false };
  if (file.startsWith("src/"))
    return {
      packages: UNIT_TEST.test(file) ? [] : ["broadcast"],
      unit: "all",
      browser: !UNIT_TEST.test(file),
    };
  if (file.startsWith("public/"))
    return {
      packages: file.startsWith("public/broadcast/") ? ["broadcast"] : [],
      unit: "all",
      browser: true,
    };
  if (/^(help-site|e2e\/tests|e2e\/utils)\//.test(file)) {
    return { packages: [], unit: "none", browser: true };
  }
  return EVERYTHING;
};

const HOW_MANY = ["none", "changed", "all"];
const most = (kinds) => HOW_MANY[Math.max(...kinds.map((kind) => HOW_MANY.indexOf(kind)))];

export const whatToCheck = (files) => {
  const checks = files.length > 0 ? files.map(checksFor) : [EVERYTHING];
  return {
    docsOnly: files.length > 0 && files.every(isDocument),
    packages: PACKAGES.filter((name) => checks.some(({ packages }) => packages.includes(name))),
    unit: most(checks.map(({ unit }) => unit)),
    integration: files.length > 0 ? most(files.map(integrationFor)) : "all",
    browser: checks.some(({ browser }) => browser),
  };
};

/** What a pull request with these files left out, which is what is left to run once it is merged. */
export const leftAfter = (files) => {
  const done = whatToCheck(files);
  const packages = PACKAGES.filter((name) => !done.packages.includes(name));
  // All of them have to pass before a release, so master makes up for the ones left out.
  const integration = done.integration === "all" ? "none" : "all";
  return {
    docsOnly: !done.docsOnly && packages.length === 0 && integration === "none",
    packages,
    unit: done.unit === "all" ? "none" : "all",
    integration,
    browser: true,
    phones: done.browser ? "extra" : "all",
  };
};

/** What the pull request changes, also once it is merged. A moved file counts under its old name too. */
const changedFiles = () =>
  execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter(Boolean);

const main = () => {
  const { PASSED_ON, TESTED_IN, GITHUB_EVENT_NAME } = process.env;
  if (PASSED_ON)
    console.log(`All of it has passed on ${PASSED_ON}, and only a release was cut since.`);
  else if (TESTED_IN) console.log(`These files have passed on ${TESTED_IN}. This runs the rest.`);
  let files = [];
  if (GITHUB_EVENT_NAME === "pull_request" || TESTED_IN) {
    try {
      files = changedFiles();
    } catch (error) {
      console.warn(`Could not list the changed files, so everything runs. ${error}`);
    }
  }
  const choose = () => {
    if (PASSED_ON) return NOTHING;
    return TESTED_IN && files.length > 0 ? leftAfter(files) : whatToCheck(files);
  };
  const { docsOnly, packages, unit, integration, browser, phones = "all" } = choose();
  const outputs = [
    `docs-only=${docsOnly}`,
    `packages=${packages.map((name) => `--filter=${MANIFESTS[name].name}`).join(" ") || "none"}`,
    `unit=${unit}`,
    `integration=${integration}`,
    `browser=${browser}`,
    `phones=${phones}`,
  ].join("\n");
  console.log(outputs);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${outputs}\n`);
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
