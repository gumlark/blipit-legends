import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { vitestArguments } from "../broadcast-tests.mjs";
import { split } from "../unit-tests.mjs";
import { expectedCoverageReports } from "../merge-broadcast-coverage.mjs";
import { expectedPlaywrightReports } from "./validate-playwright-reports.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const workflows = join(root, ".github/workflows");
const workflow = readFileSync(join(workflows, "ci.yml"), "utf8");
const broadcastJob = workflow.split("\n  broadcast:\n")[1].split("\n  broadcast-coverage:\n")[0];
const browserWorkflow = readFileSync(join(workflows, "playwright-e2e.yml"), "utf8");
const browserJob = browserWorkflow.split("\n  e2e:\n")[1].split("\n  merge-reports:\n")[0];

const broadcastParts = (job = broadcastJob) => {
  const matrix = job.match(/^      matrix:\n([\s\S]*?)^    steps:/m)?.[1];
  assert.ok(matrix, "broadcast matrix is missing");
  const entries = matrix.match(/^[ \t]+part:[ \t]*\n[ \t]+\[[ \t]*\n([\s\S]*?)^[ \t]+\]/m)?.[1];
  assert.ok(entries, "broadcast matrix.part must be a YAML flow list");
  return entries
    .split("\n")
    .map((part) => part.trim().replace(/,$/, ""))
    .filter(Boolean);
};

test("CLI shards select current listed files once and counted excludes those same files", () => {
  const listed = Object.keys(
    JSON.parse(readFileSync(join(root, "scripts/long-unit-tests.json"), "utf8")),
  )
    .filter((file) => file.startsWith("packages/broadcast/"))
    .map((file) => file.slice("packages/broadcast/".length))
    .sort();
  const parts = broadcastParts();
  assert.equal(parts.filter((part) => part === "counted").length, 1);
  const shards = parts.filter((part) => part.startsWith("long "));
  const parsed = shards.map((part) => {
    const match = part.match(/^long (\d+)\/(\d+)$/);
    assert.ok(match, `invalid broadcast matrix part: ${part}`);
    return { part, index: Number(match[1]), count: Number(match[2]) };
  });
  const count = parsed[0]?.count;
  assert.ok(count > 0);
  assert.ok(parsed.every(({ count: shardCount }) => shardCount === count));
  assert.deepEqual(
    parsed.map(({ index }) => index).sort((a, b) => a - b),
    Array.from({ length: count }, (_, index) => index + 1),
  );
  assert.equal(expectedCoverageReports.length, parts.length);
  const selected = parsed.flatMap(({ part, index, count: shardCount }) => {
    const files =
      vitestArguments(["long", `${index}/${shardCount}`, "--coverage"])?.slice(1, -1) ?? [];
    assert.ok(files.length > 0, `${part} selects no files`);
    return files;
  });
  assert.deepEqual(selected.sort(), listed);
  const excluded = vitestArguments(["counted", "--coverage"])
    .filter((arg) => arg.startsWith("--exclude="))
    .map((arg) => arg.slice("--exclude=".length));
  assert.deepEqual(excluded.sort(), listed);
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
  const current = Array.from({ length: 12 }, (_, i) =>
    vitestArguments(["long", `${i + 1}/12`, "--coverage"], proposed).slice(1, -1),
  );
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

test("heavy jobs share non-replacing repository slots without serializing one PR", () => {
  const parts = broadcastParts();
  const browsers = [...browserJob.matchAll(/- browser: (\w+)\n\s+shardIndex: (\d+)/g)].map(
    ([, name, index]) => ({ browser: name, shardIndex: index }),
  );
  const allGroups = [];
  for (const [job, rows] of [
    [broadcastJob, parts.map((part) => ({ part }))],
    [browserJob, browsers],
  ]) {
    const concurrency = job.match(/    concurrency:\n((?:      .*\n)+)/)?.[1];
    assert.ok(concurrency, "missing job-level slots");
    assert.match(concurrency, /^      queue: max$/m);
    assert.doesNotMatch(concurrency, /cancel-in-progress:/);
    const template = concurrency.match(/^      group: (.+)$/m)?.[1];
    assert.ok(template);
    let groups;
    if (job === browserJob) {
      assert.match(job, /^    needs: \[select-browser\]$/m);
      assert.match(job, /^    if: \$\{\{ !cancelled\(\) && /m);
      assert.match(
        job,
        /^    name: E2E \(\$\{\{ matrix\.browser \}\}-shard-\$\{\{ matrix\.shardIndex \}\}\)$/m,
      );
      assert.match(
        job,
        /PLAYWRIGHT_BLOB_OUTPUT_NAME: report-\$\{\{ matrix\.browser \}\}-\$\{\{ matrix\.shardIndex \}\}\.zip/,
      );
      assert.match(
        template,
        /needs\.select-browser\.result == 'success' && needs\.select-browser\.outputs\.browser == 'true'/,
      );
      assert.match(job, /name: Require successful browser selection[\s\S]*?run: exit 1/);
      const sharedTemplate = template.match(
        /format\('([^']+)', matrix\.browser, matrix\.shardIndex\)/,
      )?.[1];
      const noOpTemplate = template.match(
        /format\('([^']+)', github\.run_id, matrix\.browser, matrix\.shardIndex\)/,
      )?.[1];
      assert.ok(sharedTemplate);
      assert.ok(noOpTemplate);
      const format = (pattern, ...values) =>
        pattern.replace(/\{(\d+)\}/g, (_, index) => values[Number(index)]);
      const sharedGroups = rows.map((row) => format(sharedTemplate, row.browser, row.shardIndex));
      const noOpGroups = rows.map((row) =>
        format(noOpTemplate, "run-id", row.browser, row.shardIndex),
      );
      assert.equal(new Set(sharedGroups).size, rows.length, "browser shards need distinct slots");
      assert.equal(new Set(noOpGroups).size, rows.length, "no-op shards need unique slots");
      assert.ok(noOpGroups.every((group) => group.includes("run-id")));
      assert.deepEqual(
        expectedPlaywrightReports.slice().sort(),
        rows.map((row) => `report-${row.browser}-${row.shardIndex}.zip`).sort(),
      );
      groups = sharedGroups;
    } else {
      groups = rows.map((row) =>
        template.replace(/\$\{\{ matrix\.(\w+) \}\}/g, (_, field) => {
          assert.ok(Object.hasOwn(row, field), `unknown slot field ${field}`);
          return row[field];
        }),
      );
    }
    // No ref, run ID, event or draft suffix: another PR, draft, push or rerun uses the same slots.
    if (job !== browserJob) assert.ok(groups.every((group) => !group.includes("${{")));
    assert.equal(new Set(groups).size, rows.length, "one PR must have distinct slots");
    assert.equal(Number(job.match(/max-parallel: (\d+)/)?.[1]), rows.length);
    allGroups.push(...groups);
  }
  assert.equal(
    new Set(allGroups).size,
    allGroups.length,
    "broadcast and E2E slots must not collide",
  );
});

test("shared slot holders are bounded and merge inputs outlive the queue", () => {
  for (const job of [broadcastJob, browserJob]) {
    assert.match(job, /^    timeout-minutes: 45$/m);
    assert.match(job, /retention-days: 30/);
  }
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

test("broadcast selection runs for missing or matching package filters", () => {
  const script = scriptAfter("Select broadcast tests");
  const dir = mkdtempSync(join(tmpdir(), "broadcast-gating-"));
  try {
    for (const [packages, expected] of [
      ["", "true"],
      ["none", "false"],
      ["--filter=@blipit/league", "false"],
      ["--filter=@blipit/league --filter=@blipit/broadcast", "true"],
      ["--filter=@blipit/broadcast-extra", "false"],
    ]) {
      const output = join(dir, `${expected}-${packages.length}`);
      const result = run(script, { PACKAGES: packages, GITHUB_OUTPUT: output });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(output, "utf8").trim(), `needed=${expected}`);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("engine coverage sharding follows package selection", () => {
  const script = scriptAfter("Select engine coverage shards");
  const dir = mkdtempSync(join(tmpdir(), "engine-coverage-selection-"));
  try {
    for (const [packages, expected] of [
      ["", "true"],
      ["none", "false"],
      ["--filter=@blipit/league", "false"],
      ["--filter=@blipit/engine", "true"],
      ["--filter=@blipit/engine --filter=@blipit/broadcast", "true"],
      ["--filter=@blipit/engine-extra", "false"],
    ]) {
      const output = join(dir, `${expected}-${packages.length}`);
      const result = run(script, { PACKAGES: packages, GITHUB_OUTPUT: output });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(output, "utf8").trim(), `needed=${expected}`);
    }
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("remaining package coverage excludes engine and broadcast only", () => {
  const script = scriptAfter("Test remaining package coverage");
  const capture = `yarn() { printf '<%s>\\n' "$@"; }\n${script}`;
  for (const [packages, expected] of [
    [
      "",
      [
        "<packages:test:coverage>",
        "<--filter=!@blipit/broadcast>",
        "<--filter=!@blipit/engine>",
      ].join("\n"),
    ],
    ["--filter=@blipit/engine", ""],
    [
      "--filter=@blipit/engine --filter=@blipit/league",
      ["<packages:test:coverage>", "<--filter=@blipit/league>"].join("\n"),
    ],
    [
      "--filter=@blipit/broadcast --filter=@blipit/league",
      ["<packages:test:coverage>", "<--filter=@blipit/league>"].join("\n"),
    ],
  ]) {
    const result = run(capture, { PACKAGES: packages });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected);
  }
});

test("required build accepts only expected coverage skips", () => {
  assert.match(
    workflow,
    /needs: \[select-broadcast\]\s+if: needs\.select-broadcast\.outputs\.needed == 'true'/,
  );
  assert.match(workflow, /needs: \[select-broadcast, broadcast\]/);
  assert.match(workflow, /engine-coverage-merge/);
  const script = scriptAfter("The tests and the build have passed");
  const good = {
    UNIT: "success",
    PACKAGES: "success",
    SELECTION: "success",
    BROADCAST_NEEDED: "false",
    BROADCAST: "skipped",
    BROADCAST_COVERAGE: "skipped",
    ENGINE_COVERAGE_NEEDED: "false",
    ENGINE_COVERAGE: "skipped",
  };
  for (const [overrides, success] of [
    [{ BROADCAST_NEEDED: "true", BROADCAST: "success", BROADCAST_COVERAGE: "success" }, true],
    [{ BROADCAST_NEEDED: "false", BROADCAST: "skipped", BROADCAST_COVERAGE: "skipped" }, true],
    [{ ENGINE_COVERAGE_NEEDED: "true", ENGINE_COVERAGE: "success" }, true],
    [{ ENGINE_COVERAGE_NEEDED: "true", ENGINE_COVERAGE: "skipped" }, false],
    [{ ENGINE_COVERAGE_NEEDED: "false", ENGINE_COVERAGE: "success" }, false],
    [{ ENGINE_COVERAGE_NEEDED: "", ENGINE_COVERAGE: "skipped" }, false],
    [{ BROADCAST_NEEDED: "true", BROADCAST: "skipped", BROADCAST_COVERAGE: "skipped" }, false],
    [{ BROADCAST_NEEDED: "true", BROADCAST: "success", BROADCAST_COVERAGE: "failure" }, false],
    [{ BROADCAST_NEEDED: "true", BROADCAST: "cancelled", BROADCAST_COVERAGE: "skipped" }, false],
    [{ BROADCAST_NEEDED: "true", BROADCAST: "success", BROADCAST_COVERAGE: "cancelled" }, false],
    [{ BROADCAST_NEEDED: "false", BROADCAST: "failure", BROADCAST_COVERAGE: "skipped" }, false],
    [{ BROADCAST_NEEDED: "", BROADCAST: "skipped", BROADCAST_COVERAGE: "skipped" }, false],
    [
      {
        UNIT: "failure",
        BROADCAST_NEEDED: "false",
        BROADCAST: "skipped",
        BROADCAST_COVERAGE: "skipped",
      },
      false,
    ],
    [
      {
        SELECTION: "failure",
        BROADCAST_NEEDED: "false",
        BROADCAST: "skipped",
        BROADCAST_COVERAGE: "skipped",
      },
      false,
    ],
  ]) {
    const result = run(script, { ...good, ...overrides });
    assert.equal(result.status === 0, success, JSON.stringify(overrides));
  }
});

// GitHub knows a required check by its name alone. A second job of that name counts for it, also
// when it is skipped, and the pull request then merges without waiting for the tests.
test("no two jobs have the same name on a pull request", () => {
  const files = new Map();
  for (const file of readdirSync(workflows)) {
    const [, jobs] = readFileSync(join(workflows, file), "utf8").split(/^jobs:\n/m);
    for (const job of jobs.split(/^(?=  [\w-]+:$)/m).filter((part) => /^  [\w-]/.test(part))) {
      const name = job.match(/^    name: (.+)$/m)?.[1] ?? job.match(/^  ([\w-]+):/)[1];
      files.set(name, [...(files.get(name) ?? []), file]);
    }
  }
  assert.deepEqual(files.get("build"), ["ci.yml"]);
  assert.deepEqual(
    [...files].filter(([, from]) => from.length > 1),
    [],
  );
});
