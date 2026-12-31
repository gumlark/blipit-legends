import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { FOLDERS, listFiles, readSeconds, split, vitestRuns } from "../integration-tests.mjs";
import { expectedPlaywrightReports } from "./validate-playwright-reports.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const workflows = join(root, ".github/workflows");
const workflow = readFileSync(join(workflows, "ci.yml"), "utf8");
const browserWorkflow = readFileSync(join(workflows, "playwright-e2e.yml"), "utf8");
const browserJob = browserWorkflow.split("\n  e2e:\n")[1].split("\n  again:\n")[0];

const integrationJob = workflow
  .split("\n  integration:\n")[1]
  .split("\n  # The coverage limits")[0];

const integrationParts = () =>
  integrationJob
    .match(/^        part: \[(.+)\]$/m)[1]
    .split(",")
    .map((part) => part.trim());

test("the parts run every integration test once, and take about as long as each other", () => {
  const parts = integrationParts();
  assert.deepEqual(
    parts,
    parts.map((_, index) => `${index + 1}/${parts.length}`),
  );
  const seconds = readSeconds();
  const selected = parts.map((part) =>
    Object.entries(vitestRuns([part])).flatMap(([name, [, ...files]]) =>
      files.map((file) => `${FOLDERS[name].root}${file}`),
    ),
  );
  assert.deepEqual(selected.flat().sort(), listFiles());
  const totals = selected.map((files) => files.reduce((sum, file) => sum + seconds[file], 0));
  // One file can force a part longer than the others. Past a fifth, split that file or add a part.
  assert.ok(Math.max(...totals) <= Math.min(...totals) * 1.2, totals.join(", "));
});

test("historical rounded averages improve held-out balance without changing historical test work", () => {
  // Fixture only: future retuning or additions to the live timing list must remain possible.
  // Tuple: previous estimate, training run 1, training run 2, held-out run (seconds).
  const { seconds } = JSON.parse(
    readFileSync(join(root, "scripts/ci/fixtures/broadcast-timings.json"), "utf8"),
  );
  const proposed = Object.fromEntries(
    Object.entries(seconds).map(([file, [, first, second]]) => [
      file,
      Math.round((first + second) / 2),
    ]),
  );
  const original = Object.fromEntries(Object.entries(seconds).map(([file, [old]]) => [file, old]));
  const previous = split(original, 12);
  const current = split(proposed, 12);
  assert.deepEqual(current.flat().sort(), Object.keys(original).sort());
  for (const sample of [1, 2, 3]) {
    const totals = (parts) =>
      parts.map((files) => files.reduce((total, file) => total + seconds[file][sample], 0));
    const before = totals(previous);
    const after = totals(current);
    assert.ok(Math.max(...after) < Math.max(...before), `sample ${sample} regressed`);
    assert.ok(Math.abs(after.reduce((a, b) => a + b) - before.reduce((a, b) => a + b)) < 1e-6);
  }
});

test("one ready PR cannot block another PR or master on a shared shard", () => {
  for (const [source, job, prefix] of [
    [workflow, integrationJob, "ci-"],
    [browserWorkflow, browserJob, "playwright-e2e-"],
  ]) {
    // A run may supersede its own stale revision. Independent runs share only runner capacity.
    assert.match(source, /^  push:\n    branches:\n      - master$/m);
    const group = source.match(/^concurrency:\n  group: (.+)$/m)?.[1];
    assert.ok(group?.startsWith(prefix));
    assert.match(group, /github\.ref/);
    assert.doesNotMatch(job, /^    concurrency:/m);
    assert.match(job, /^      fail-fast: false$/m);
  }
  assert.match(browserJob, /max-parallel: 11$/m);
  assert.match(browserJob, /^    needs: \[select-browser\]$/m);
  assert.match(browserJob, /^    if: \$\{\{ !cancelled\(\) && /m);
  assert.match(
    browserJob,
    /^    name: E2E \(\$\{\{ matrix\.browser \}\}-part-\$\{\{ matrix\.shardIndex \}\}\)$/m,
  );
  assert.match(
    browserJob,
    /PLAYWRIGHT_BLOB_OUTPUT_NAME: report-\$\{\{ matrix\.browser \}\}-\$\{\{ matrix\.shardIndex \}\}\.zip/,
  );
  assert.match(browserJob, /name: Require successful browser selection[\s\S]*?run: exit 1/);
  const rows = [...browserJob.matchAll(/- browser: (\w+)\n\s+shardIndex: (\d+)/g)];
  assert.equal(rows.length, 11);
  assert.deepEqual(
    expectedPlaywrightReports.slice().sort(),
    rows.map(([, browser, index]) => "report-" + browser + "-" + index + ".zip").sort(),
  );
});

test("a merge of tested files runs the browser tests only on the phones that pull requests leave out", () => {
  const rows = browserJob.split(/^          - browser: /m).slice(1);
  const projects = (row, phones, event) =>
    [
      ...row
        .match(/projects: ([\s\S]*?)\n            grep/)[1]
        .replaceAll("needs.select-browser.outputs.phones != 'extra'", String(phones !== "extra"))
        .replace(/\(github\.event_name.*?'release\/'\)\)/g, String(event === "push"))
        .replace(/\$\{\{ (true|false) && '(.*?)' \|\| '' \}\}/g, (_, yes, then) =>
          yes === "true" ? then : "",
        )
        .matchAll(/--project=([\w-]+)/g),
    ].map(([, name]) => name);
  for (const row of rows) {
    const [all, pull, extra] = [
      ["all", "push"],
      ["all", "pull_request"],
      ["extra", "push"],
    ].map(([phones, event]) => projects(row, phones, event));
    if (row.startsWith("league")) continue;
    assert.ok(pull.length > 1 && extra.length === 1);
    assert.deepEqual([...pull, ...extra].sort(), all.sort());
  }
  assert.match(
    browserJob,
    /NEEDED: \$\{\{ needs\.select-browser\.outputs\.browser == 'true' && \(needs\.select-browser\.outputs\.phones != 'extra' \|\| matrix\.browser != 'league'\) \}\}/,
  );
  // Every step but the first asks for it.
  const steps = browserJob.split(/^      - name: /m).slice(2);
  assert.ok(steps.every((step) => /^        if: .*env\.NEEDED == 'true'$/m.test(step)));
});

test("the checks that master asks for by name fail when any part of the browser tests does", () => {
  const job = browserWorkflow.split("\n  required-names:\n")[1].split("\n  merge-reports:\n")[0];
  assert.match(job, /^    name: E2E \(\$\{\{ matrix\.check \}\}\)$/m);
  assert.deepEqual(job.match(/\w+-shard-\d/g), [
    "chromium-shard-1",
    "chromium-shard-2",
    "chromium-shard-3",
    "webkit-shard-1",
    "webkit-shard-2",
    "webkit-shard-3",
    "league-shard-1",
  ]);
  assert.match(job, /^    needs: \[e2e, again\]$/m);
  assert.match(job, /^    if: \$\{\{ !cancelled\(\) && /m);
  assert.match(job, /RESULT: \$\{\{ needs\.e2e\.result \}\}/);
  assert.match(job, /AGAIN: \$\{\{ needs\.again\.result \}\}/);
  const script = job.match(/run: \|\n((?:          .*\n)+)/)[1].replace(/^          /gm, "");
  const cwd = mkdtempSync(join(tmpdir(), "required-names-"));
  const ends = (RESULT, AGAIN) =>
    spawnSync("bash", ["-e", "-c", script], { cwd, env: { ...process.env, RESULT, AGAIN } }).status;
  const all = ["success", "failure", "cancelled", "skipped"];
  try {
    // Nothing failed, so nothing ran again. The lists are gone after a week, and then a third try
    // that failed still counts.
    const nothingListed = () => {
      for (const result of all) {
        assert.equal(ends(result, "skipped") === 0, result === "success");
        assert.equal(ends("success", result) === 0, result === "skipped");
      }
    };
    nothingListed();
    // Handed-over failures count until they have passed, also when the job for that didn't start.
    mkdirSync(join(cwd, "failed"));
    writeFileSync(join(cwd, "failed/tablet-1.txt"), "");
    nothingListed();
    writeFileSync(join(cwd, "failed/webkit-1.txt"), "[tablet] › home.spec.ts › opens");
    for (const result of all) {
      assert.equal(ends("success", result) === 0, result === "success");
      assert.notEqual(ends("failure", result), 0);
    }
  } finally {
    rmSync(cwd, { recursive: true });
  }
});

test("jobs time out and retain all merge inputs for retries", () => {
  for (const job of [integrationJob, browserJob]) assert.match(job, /^    timeout-minutes: 45$/m);
  assert.match(browserJob, /retention-days: 30/);
  assert.match(browserWorkflow, /select-browser:\n[\s\S]*?run: node scripts\/what-to-check\.mjs/);
  assert.match(
    browserWorkflow,
    /node scripts\/ci\/validate-playwright-reports\.mjs all-blob-reports/,
  );
  assert.ok(
    browserWorkflow.indexOf("Verify all shard reports are present") <
      browserWorkflow.indexOf("Merge into HTML report"),
  );
});

const scriptAfter = (name) => {
  const section = workflow.split(`      - name: ${name}\n`)[1];
  assert.ok(section, `missing step: ${name}`);
  const match = section.match(/        run: \|\n((?:          .*\n)+)/);
  assert.ok(match, `missing script: ${name}`);
  return match[1].replace(/^          /gm, "");
};

const run = (script, env) => {
  const result = spawnSync("bash", ["-e", "-c", script], {
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  assert.ifError(result.error);
  return result;
};

test("required build condition models workflow cancellation, not dependency cancellation", () => {
  const build = workflow.split("\n  build:\n")[1];
  const condition = build.match(/^    if: \$\{\{ (.+) \}\}$/m)?.[1];
  assert.ok(condition);
  // GitHub docs: an explicit status function overrides the implicit success() gate.
  // cancelled() means the workflow was cancelled. This model is not a live scheduler test.
  assert.match(condition, /\b(cancelled|always|success|failure)\(/);
  const evaluate = new Function("cancelled", "success", "needs", `return ${condition}`);
  for (const result of ["success", "failure", "cancelled", "skipped"]) {
    const needs = { broadcast: { result } };
    assert.equal(
      evaluate(
        () => false,
        () => result === "success",
        needs,
      ),
      true,
      `an active workflow must evaluate its gate after dependency ${result}`,
    );
    assert.equal(
      evaluate(
        () => true,
        () => result === "success",
        needs,
      ),
      false,
      "a superseded workflow must not retain the gate",
    );
  }
});

test("the required build accepts a skipped job only when it was meant to be skipped", () => {
  assert.match(workflow, /^    needs: \[select, unit, integration, coverage, packages\]$/m);
  const script = scriptAfter("The tests and the build have passed");
  const pull = {
    DRAFT: "false",
    PULL_REQUEST: "true",
    DOCS_ONLY: "false",
    UNIT_NEEDED: "all",
    INTEGRATION_NEEDED: "changed",
    SELECTION: "success",
    UNIT: "success",
    INTEGRATION: "success",
    COVERAGE: "skipped",
    PACKAGES: "success",
  };
  const skipped = { UNIT: "skipped", INTEGRATION: "skipped", PACKAGES: "skipped" };
  const none = { UNIT_NEEDED: "none", INTEGRATION_NEEDED: "none", DOCS_ONLY: "true" };
  for (const [overrides, success] of [
    [{}, true],
    [{ DRAFT: "true", INTEGRATION: "skipped" }, true],
    [{ INTEGRATION_NEEDED: "none", INTEGRATION: "skipped" }, true],
    [{ UNIT_NEEDED: "none", UNIT: "skipped" }, true],
    [{ ...skipped, ...none }, true],
    [{ PULL_REQUEST: "false", COVERAGE: "success" }, true],
    [{ PULL_REQUEST: "false" }, false],
    // The selection didn't say anything.
    [{ ...skipped, UNIT_NEEDED: "", INTEGRATION_NEEDED: "", DOCS_ONLY: "" }, false],
    [{ ...none, ...skipped, SELECTION: "failure" }, false],
    ...["UNIT", "INTEGRATION", "PACKAGES"].flatMap((job) =>
      ["failure", "cancelled", "skipped"].map((result) => [{ [job]: result }, false]),
    ),
    [{ PULL_REQUEST: "false", COVERAGE: "failure" }, false],
  ]) {
    const result = run(script, { ...pull, ...overrides });
    assert.equal(result.status === 0, success, JSON.stringify(overrides));
  }
});

test("a draft runs the quick parts only, and its build can't stand in for the required one", () => {
  // Leaving draft has to start everything, and a pull request runs the 3D tests only by hand.
  assert.match(workflow, /^    types: \[opened, synchronize, reopened, ready_for_review\]$/m);
  assert.doesNotMatch(
    readFileSync(join(workflows, "playwright-3d.yml"), "utf8").split(/^jobs:$/m)[0],
    /^  pull_request:/m,
  );
  const fill = (expression, github) =>
    new Function("github", `return ${expression.replaceAll(".", "?.")}`)(github);
  const name = workflow.match(/^  build:\n    name: \$\{\{ (.+) \}\}$/m)[1];
  const condition = integrationJob
    .match(/^    if: >-\n      (.+)$/m)[1]
    .replace(/needs\.[\w.-]+/, "needed");
  for (const [event, draft] of [
    [{ pull_request: { draft: true } }, true],
    [{ pull_request: { draft: false } }, false],
    [{}, false],
  ]) {
    for (const needed of ["all", "changed", "none"]) {
      const runs = new Function("needed", "github", `return ${condition.replaceAll(".", "?.")}`);
      assert.equal(runs(needed, { event }), !draft && needed !== "none");
    }
    assert.equal(fill(name, { event }) === "build", !draft);
  }
});

// GitHub knows a required check by its name alone. A second job of that name counts for it, also
// when it is skipped, and the pull request then merges without waiting for the tests.
test("no two jobs have the same name on a pull request", () => {
  const files = new Map();
  for (const file of readdirSync(workflows)) {
    const [, jobs] = readFileSync(join(workflows, file), "utf8").split(/^jobs:\n/m);
    for (const job of jobs.split(/^(?=  [\w-]+:$)/m).filter((part) => /^  [\w-]/.test(part))) {
      const written = job.match(/^    name: (.+)$/m)?.[1] ?? job.match(/^  ([\w-]+):/)[1];
      // The name on anything but a draft.
      const name = written.replace(/^\$\{\{ .+ \|\| '(.+)' \}\}$/, "$1");
      files.set(name, [...(files.get(name) ?? []), file]);
    }
  }
  assert.deepEqual(files.get("build"), ["ci.yml"]);
  assert.deepEqual(
    [...files].filter(([, from]) => from.length > 1),
    [],
  );
});
