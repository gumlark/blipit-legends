import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  bringBack,
  type Change,
  type Job,
  newerSaves,
  problemsCutting,
  problemsWith,
  readChecks,
  savedVersionsIn,
  toldAlready,
} from "../../scripts/release";

// Of the small repositories below, never the real one.
const CHANGELOG = ["CHANGELOG", "md"].join(".");
const SCRIPT = join(process.cwd(), "scripts/release.ts");

describe("the required checks of a commit", () => {
  const job = (name: string, conclusion: string | null, run = 1): Job => ({
    name,
    run,
    conclusion,
    status: conclusion ? "completed" : "in_progress",
  });

  it("have passed only when each one says so", () => {
    expect(
      readChecks(["build", "lint"], [job("build", "success"), job("lint", "success")]),
    ).toEqual({ missing: [], waiting: [], failed: [] });
    expect(readChecks(["build", "lint"], [job("build", "success")]).missing).toEqual(["lint"]);
    expect(readChecks(["build"], [job("build", null)]).waiting).toEqual(["build"]);
  });

  it.each(["failure", "cancelled", "skipped", "timed_out", "neutral"])("haven't when %s", (end) => {
    expect(readChecks(["lint"], [job("lint", end)]).failed).toEqual([`lint (${end})`]);
  });

  it("go by the newest run", () => {
    const jobs = [job("lint", "success", 2), job("lint", "failure", 1)];
    expect(readChecks(["lint"], jobs).failed).toEqual([]);
    expect(readChecks(["lint"], [...jobs, job("lint", "failure", 3)]).failed).toHaveLength(1);
  });

  it("can't pass when GitHub names none", () => {
    expect(() => readChecks([], [])).toThrow("no required checks");
  });
});

describe("a new release", () => {
  const told = (...versions: string[]) =>
    versions.map((one) => `## ${one}\n\n- Something.\n`).join("\n");
  const now = {
    version: "1.2.0",
    isHotfix: false,
    released: ["1.0.0", "1.1.0"],
    branches: ["release/1.1.0", "release/1.1.0-back"],
    changelog: `# Changelog\n\n${told("1.1.0", "1.0.0")}`,
  };

  it("can be cut when nothing is in its way", () => {
    expect(problemsCutting(now)).toEqual([]);
  });

  it.each([true, false])("stops when its number is taken (hotfix: %s)", (isHotfix) => {
    const cut = { ...now, isHotfix };
    expect(problemsCutting({ ...cut, version: "1.1.0" })).toEqual([
      expect.stringContaining("1.1.0 is out already"),
    ]);
    expect(problemsCutting({ ...cut, branches: ["release/1.2.0"] })).toEqual([
      expect.stringContaining("release/1.2.0 exists already"),
    ]);
  });

  it("waits for a hotfix to come back and for another release, unless it is urgent", () => {
    const cut = { ...now, released: [...now.released, "1.1.1"], branches: ["release/1.3.0"] };
    expect(problemsCutting(cut)).toEqual([
      expect.stringContaining("Merge the pull request of release/1.1.1-back first"),
      expect.stringContaining("Another release is under way: release/1.3.0"),
    ]);
    expect(problemsCutting({ ...cut, version: "1.1.2", isHotfix: true })).toEqual([]);
  });
});

describe("what a device has stored", () => {
  const schema = (name: string, version: number) =>
    `const ${name}: RxJsonSchema<Omit<Row, "x">> = {\n  version: ${version},\n};\n`;

  it("is read from the schemas", () => {
    expect(savedVersionsIn(schema("teams", 6) + schema("players", 2))).toEqual({
      teams: 6,
      players: 2,
    });
  });

  it("is trouble for an older game only when a version is higher", () => {
    expect(newerSaves({ teams: 6 }, { teams: 6, games: 0 })).toEqual([]);
    expect(newerSaves({ teams: 5 }, { teams: 6 })).toEqual(["teams"]);
    expect(newerSaves({ teams: 6 }, { teams: 6, games: 1 })).toEqual(["games"]);
    expect(newerSaves({ teams: 7 }, { teams: 6 })).toEqual([]);
  });
});

describe("a fix that is out", () => {
  const master = "# New\n\n## 1.2.0\n\n- Hats.\n\n## 1.1.0\n\n- Bats.\n";
  const fixed = "# New\n\n## 1.1.1\n\n- A fix.\n\n## 1.1.0\n\n- Bats.\n";

  it("takes its place in master's changelog", () => {
    expect(bringBack(master, "1.1.1", fixed)).toBe(
      "# New\n\n## 1.2.0\n\n- Hats.\n\n## 1.1.1\n\n- A fix.\n\n## 1.1.0\n\n- Bats.\n",
    );
    expect(bringBack(fixed, "1.1.1", fixed)).toBe(fixed);
    expect(() => bringBack(master, "1.1.2", fixed)).toThrow("no lines for 1.1.2");
  });

  it("isn't told a second time", () => {
    const again = { file: ".changes/a.md", level: "patch" as const, lines: ["A fix."] };
    const other = { file: ".changes/b.md", level: "minor" as const, lines: ["Balls."] };
    expect(toldAlready(fixed, [again, other])).toEqual([".changes/a.md"]);
    const change: Change = {
      files: ["src/a.ts"],
      addedNotes: [".changes/a.md"],
      branch: "claude/a",
      versionBefore: "1.1.1",
      version: "1.1.1",
      changelog: fixed,
    };
    expect(problemsWith(change, [again])).toEqual([expect.stringContaining("delete them")]);
    const back = { ...change, branch: "release/1.1.1-back", versionBefore: "1.1.0" };
    expect(problemsWith(back, [other])).toEqual([]);
    expect(problemsWith(back, [again])).toEqual([expect.stringContaining("delete them")]);
  });
});

describe("a release, in a real repository", () => {
  let home: string;
  let work: string;
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "A",
    GIT_AUTHOR_EMAIL: "a@example.com",
    GIT_COMMITTER_NAME: "A",
    GIT_COMMITTER_EMAIL: "a@example.com",
    GIT_CONFIG_GLOBAL: "/dev/null",
  };
  // A commit hook that runs the tests hands its own repository to every git started below it.
  for (const name of Object.keys(env))
    if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX)$/.test(name)) delete env[name as keyof typeof env];

  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: work, env, encoding: "utf8", stdio: "pipe" }).trim();
  const read = (file: string) => readFileSync(join(work, file), "utf8");
  const commit = (title: string, files: Record<string, string>): string => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(work, file)), { recursive: true });
      writeFileSync(join(work, file), text);
    }
    git("add", "-A");
    git("commit", "--quiet", "-m", title);
    return git("rev-parse", "HEAD");
  };
  const runWith = (args: string[], more: Record<string, string>) =>
    spawnSync(
      process.execPath,
      ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args],
      {
        cwd: work,
        env: { ...env, ...more },
        encoding: "utf8",
      },
    );
  const run = (...args: string[]) => runWith(args, {});
  const note = (level: string, line: string) => `---\nlevel: ${level}\n---\n\n- ${line}\n`;
  const schema = (version: number) =>
    `const teams: RxJsonSchema<Team> = {\n  version: ${version},\n};\n`;
  const branches = () => git("ls-remote", "--heads", "origin");

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "hotfix-"));
    work = join(home, "work");
    mkdirSync(work);
    execFileSync("git", ["init", "--quiet", "--bare", join(home, "origin")], { env });
    git("init", "--quiet", "-b", "master");
    git("remote", "add", "origin", join(home, "origin"));
    const live = commit("Release 1.1.0", {
      "package.json": '{\n  "version": "1.1.0"\n}\n',
      [CHANGELOG]: "# New\n\n## 1.1.0\n\n- Bats.\n",
      "src/teams/schema.ts": schema(1),
      "src/a.ts": "one\n",
    });
    git("tag", "v1.1.0");
    git("push", "--quiet", "origin", "master", "v1.1.0");
    git("commit", "--quiet", "--allow-empty", "-m", `Live: ${live.slice(0, 7)}`);
    git("push", "--quiet", "origin", "HEAD:production");
    git("reset", "--quiet", "--hard", live);
    commit("Not ready", { "src/new.ts": "new\n", ".changes/new.md": note("minor", "Hats.") });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const onMaster = (title: string, files: Record<string, string>): string => {
    const made = commit(title, files);
    git("push", "--quiet", "origin", "master");
    git("fetch", "--quiet", "origin");
    return made;
  };
  const fix = () =>
    onMaster("Fix a", { "src/a.ts": "two\n", ".changes/fix.md": note("patch", "A fix.") });

  it("holds only the fix and its line", () => {
    const { status, stdout } = run("take", fix());
    expect(status).toBe(0);
    expect(stdout).toContain("Fix a");
    expect(stdout).toContain("  - src/a.ts");
    expect(read("package.json")).toContain('"version": "1.1.1"');
    expect(read(CHANGELOG)).toBe("# New\n\n## 1.1.1\n\n- A fix.\n\n## 1.1.0\n\n- Bats.\n");
    expect(read("src/a.ts")).toBe("two\n");
    expect(existsSync(join(work, "src/new.ts"))).toBe(false);
  });

  it("gets back to master without its note, and leaves the others waiting", () => {
    expect(run("take", fix()).status).toBe(0);
    git("add", "-A");
    git("commit", "--quiet", "-m", "Release 1.1.1");
    git("tag", "v1.1.1");
    git("checkout", "--quiet", "master");
    const before = git("rev-parse", "HEAD");
    expect(run("back", "1.1.1")).toMatchObject({ status: 0, stderr: "" });
    expect(git("status", "--porcelain").split("\n").sort()).toEqual(
      ["D .changes/fix.md", " M CHANGELOG.md", " M package.json"].sort(),
    );
    commit("Bring 1.1.1 back", {});
    const decided = run("decide", before);
    expect(decided.stdout).toContain("release=false");
    expect(run("cut").status).toBe(0);
    expect(read(CHANGELOG)).toContain("## 1.2.0\n\n- Hats.\n\n## 1.1.1\n\n- A fix.\n");
  });

  it("gets back after another hotfix that did", () => {
    const wayBack = (version: string) => {
      git("add", "-A");
      git("commit", "--quiet", "-m", `Release ${version}`);
      // master's workflows, for a release from before they could be started on a branch.
      commit("Take master's workflows", { ".github/workflows/lint.yml": `on: # ${version}\n` });
      git("tag", `v${version}`);
      const live = git("rev-parse", "--short=7", "HEAD");
      git("checkout", "--quiet", "--detach", "origin/production");
      git("commit", "--quiet", "--allow-empty", "-m", `Live: ${live}`);
      git("push", "--quiet", "origin", "HEAD:production");
      git("checkout", "--quiet", "master");
      const { status, stderr } = run("back", version);
      expect({ status, stderr }).toEqual({ status: 0, stderr: "" });
      onMaster(`Bring ${version} back`, {});
    };
    expect(run("take", fix()).status).toBe(0);
    wayBack("1.1.1");
    const second = onMaster("Fix b", {
      "src/b.ts": "b\n",
      ".changes/b.md": note("patch", "A second fix."),
    });
    expect(run("take", second).status).toBe(0);
    wayBack("1.1.2");
    expect(read(CHANGELOG)).toContain("- A second fix.\n\n## 1.1.1\n\n- A fix.\n\n## 1.1.0");
  });

  it("isn't brought back when master lacks its code", () => {
    git("checkout", "--quiet", "--detach", "v1.1.0");
    commit("By hand", { "src/a.ts": "three\n", ".changes/x.md": note("patch", "By hand.") });
    expect(run("cut").status).toBe(0);
    commit("Release 1.1.1", {});
    git("tag", "v1.1.1");
    git("checkout", "--quiet", "master");
    expect(run("back", "1.1.1").stderr).toContain("master lacks");
  });

  it("stops at a conflict, and says where", () => {
    onMaster("Change a first", { "src/a.ts": "between\n" });
    const { status, stderr } = run("take", fix());
    expect(status).toBe(1);
    expect(stderr).toContain("In conflict: src/a.ts");
    expect(git("status", "--porcelain")).toBe("");
    expect(branches()).not.toContain("release/");
  });

  it.each<[string, () => string, string]>([
    ["isn't on master", () => commit("Mine", { "src/a.ts": "x\n" }), "isn't on master"],
    ["has no note", () => onMaster("Quiet", { "src/a.ts": "x\n" }), "bring no note"],
    [
      "is more than a fix",
      () => onMaster("Big", { "src/a.ts": "x\n", ".changes/b.md": note("minor", "Balls.") }),
      "More than a fix",
    ],
    [
      "changes how saves are stored",
      () =>
        onMaster("Store", {
          "src/teams/schema.ts": schema(2),
          ".changes/s.md": note("patch", "Saves."),
        }),
      "how teams is stored",
    ],
    ["is live already", () => git("rev-parse", "v1.1.0"), "can't be taken"],
    ["isn't a commit's number", () => "--exec=x", "isn't the number"],
  ])("refuses what %s", (_what, make, problem) => {
    const { status, stderr } = run("take", make());
    expect(stderr).toContain(problem);
    expect(status).toBe(1);
  });

  it("isn't cut twice", () => {
    expect(run("can-cut", "1.1.1", "hotfix").status).toBe(0);
    git("push", "--quiet", "origin", "HEAD:refs/heads/release/1.1.1");
    expect(run("can-cut", "1.1.1", "hotfix").stderr).toContain("release/1.1.1 exists already");
    expect(run("can-cut", "1.1.0").stderr).toContain("1.1.0 is out already");
  });

  it("refuses a merge", () => {
    git("checkout", "--quiet", "-b", "side");
    commit("Side", { "src/b.ts": "b\n" });
    git("checkout", "--quiet", "master");
    git("merge", "--quiet", "--no-ff", "-m", "Merge side", "side");
    git("push", "--quiet", "origin", "master");
    expect(run("take", git("rev-parse", "HEAD")).stderr).toContain("is a merge");
  });

  it("refuses an older release only when saves have changed since", () => {
    commit("Release 1.2.0", { "package.json": '{\n  "version": "1.2.0"\n}\n' });
    git("tag", "v1.2.0");
    expect(run("saves", "v1.1.0").status).toBe(0);
    commit("Release 1.3.0", {
      "package.json": '{\n  "version": "1.3.0"\n}\n',
      "src/teams/schema.ts": schema(2),
    });
    git("tag", "v1.3.0");
    expect(run("saves", "v1.1.0").stderr).toContain("1.3.0 stores teams in a newer way");
    expect(run("saves", "v1.3.0").status).toBe(0);
  });

  describe("after the merge of its pull request", () => {
    type Run = {
      id: number;
      event: string;
      head_branch: string;
      conclusion: string | null;
      created_at?: string;
      jobs: object[];
    };
    const passed = (name: string) => ({ name, status: "completed", conclusion: "success" });
    const checks = (id: number, event: string, conclusion = "success"): Run => ({
      id,
      event,
      head_branch: event === "push" ? "master" : "release/1.2.0",
      conclusion,
      jobs: [passed("lint"), { ...passed("build"), conclusion }],
    });
    /** Merges a release that was cut from master, with what others merged in between. */
    const merge = (meanwhile?: () => void) => {
      git("checkout", "--quiet", "-b", "release/1.2.0");
      const cut = commit("Release 1.2.0", { "package.json": '{\n  "version": "1.2.0"\n}\n' });
      git("checkout", "--quiet", "master");
      meanwhile?.();
      git("merge", "--quiet", "--no-ff", "-m", "Merge the release", "release/1.2.0");
      return { cut, merged: git("rev-parse", "HEAD") };
    };
    const pullOf = ({ cut, merged }: { cut: string; merged: string }) => ({
      base: { ref: "master" },
      head: { sha: cut },
      merge_commit_sha: merged,
    });
    /** Runs a command with a `gh` that knows only these answers. */
    const asking = (
      args: string[],
      runs: Record<string, Run[]>,
      pulls?: object[],
      more: { answers?: Record<string, unknown>; env?: Record<string, string> } = {},
    ) => {
      const answers: Record<string, unknown> = {
        ...more.answers,
        "repos/o/r/rules/branches/master": [
          { type: "deletion" },
          {
            type: "required_status_checks",
            parameters: { required_status_checks: [{ context: "lint" }, { context: "build" }] },
          },
        ],
      };
      for (const [sha, list] of Object.entries(runs)) {
        answers[`repos/o/r/actions/runs?head_sha=${sha}&per_page=100`] = {
          workflow_runs: list.map(({ jobs: _, ...one }) => ({ ...one, status: "completed" })),
        };
        for (const { id, jobs } of list)
          answers[`repos/o/r/actions/runs/${id}/jobs?per_page=100`] = { jobs };
      }
      if (pulls) answers["repos/o/r/pulls?state=all&head=o:release/1.2.0&per_page=100"] = pulls;
      const bin = join(home, "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "answers.json"), JSON.stringify(answers));
      writeFileSync(
        join(bin, "gh"),
        `#!${process.execPath}
const answer = require("./answers.json")[process.argv[3]];
if (!answer) throw new Error("gh knows nothing about " + process.argv[3]);
console.log(JSON.stringify(answer));
`,
        { mode: 0o755 },
      );
      return runWith(args, { GH_REPO: "o/r", PATH: `${bin}:${process.env.PATH}`, ...more.env });
    };
    /** Runs the gate without waiting. */
    const gate = (commit: string, runs: Record<string, Run[]>, pulls?: object[]) =>
      asking(["gate", commit, "0"], runs, pulls);

    it("doesn't wait when the pull request's checks passed on the same files", () => {
      const at = merge();
      // Merging starts runs that skip everything, after those that count.
      const closing = { ...checks(3, "pull_request", "skipped"), jobs: [] };
      const { status, stdout } = gate(
        at.merged,
        { [at.merged]: [], [at.cut]: [closing, checks(2, "pull_request")] },
        [pullOf(at)],
      );
      expect(stdout).toContain(`on the same files, in the pull request at ${at.cut.slice(0, 9)}`);
      expect(status).toBe(0);
    });

    const waits = (at: { cut: string; merged: string }, runs: Run[], pulls: object[]) => {
      const { status, stderr } = gate(at.merged, { [at.merged]: [], [at.cut]: runs }, pulls);
      expect(stderr).toContain("Still not done: lint, build");
      expect(status).toBe(1);
    };

    it("waits when something else was merged since the cut", () => {
      const at = merge(() => commit("Else", { "src/else.ts": "else\n" }));
      waits(at, [checks(2, "pull_request")], [pullOf(at)]);
    });

    it("waits when that was taken back, so that the files are the same again", () => {
      const at = merge(() => {
        commit("Else", { "src/a.ts": "else\n" });
        commit("Not so", { "src/a.ts": "one\n" });
      });
      expect(git("diff", at.cut, at.merged)).toBe("");
      waits(at, [checks(2, "pull_request")], [pullOf(at)]);
    });

    it("waits when a check of the pull request is red, still going or missing", () => {
      const at = merge();
      waits(at, [checks(2, "pull_request", "failure")], [pullOf(at)]);
      const going = checks(2, "pull_request");
      going.jobs[1] = { name: "build", status: "in_progress", conclusion: null };
      waits(at, [going], [pullOf(at)]);
      waits(at, [{ ...going, jobs: [passed("lint")] }], [pullOf(at)]);
      // The newest run counts.
      waits(at, [checks(1, "pull_request"), checks(2, "pull_request", "cancelled")], [pullOf(at)]);
    });

    it.each<[string, (pull: ReturnType<typeof pullOf>) => object[]]>([
      ["there is none", () => []],
      ["it went elsewhere", (pull) => [{ ...pull, base: { ref: "next" } }]],
      ["it ended at another commit", (pull) => [{ ...pull, head: { sha: pull.merge_commit_sha } }]],
      ["it was merged as another commit", (pull) => [{ ...pull, merge_commit_sha: pull.head.sha }]],
      ["there are two", (pull) => [pull, { ...pull, base: { ref: "next" } }]],
    ])("waits when, of pull requests, %s", (_what, pulls) => {
      const at = merge();
      waits(at, [checks(2, "pull_request")], pulls(pullOf(at)));
    });

    it("waits when only another branch had it green", () => {
      const at = merge();
      const other = { ...checks(3, "pull_request"), head_branch: "claude/a" };
      waits(at, [other], [pullOf(at)]);
      waits(at, [checks(2, "pull_request", "failure"), other], [pullOf(at)]);
    });

    it("waits when the version isn't new, since the checks may then have tested nothing", () => {
      commit("Refused before", { "package.json": '{\n  "version": "1.2.0"\n}\n' });
      git("checkout", "--quiet", "-b", "release/1.2.0");
      const cut = commit("Release 1.2.0", { "src/a.ts": "more\n" });
      git("checkout", "--quiet", "master");
      git("merge", "--quiet", "--no-ff", "-m", "Merge the release", "release/1.2.0");
      const at = { cut, merged: git("rev-parse", "HEAD") };
      waits(at, [checks(2, "pull_request")], [pullOf(at)]);
    });

    it("waits when GitHub doesn't answer about the pull request", () => {
      const at = merge();
      const { stdout, stderr } = gate(at.merged, { [at.merged]: [] });
      expect(stdout).toContain("Can't tell what the pull request's checks say");
      expect(stderr).toContain("Still not done: lint, build");
    });

    it("stops when a check has failed on the merged commit itself", () => {
      const at = merge();
      const { status, stderr } = gate(
        at.merged,
        { [at.merged]: [checks(4, "push", "failure")], [at.cut]: [checks(2, "pull_request")] },
        [pullOf(at)],
      );
      expect(stderr).toContain("Not passed: build (failure)");
      expect(status).toBe(1);
    });

    it("goes by its own checks when it is no merge, as for a hotfix", () => {
      const fixed = commit("Release 1.1.1", { "src/a.ts": "fixed\n" });
      const { status, stdout } = gate(fixed, { [fixed]: [checks(5, "workflow_dispatch")] });
      expect(stdout).toContain(`have passed on ${fixed.slice(0, 9)}`);
      expect(status).toBe(0);
    });

    describe("which brings only what its pull request tested", () => {
      const brings = (meanwhile?: () => void) => {
        git("checkout", "--quiet", "-b", "claude/a");
        const head = commit("Bats", { "src/a.ts": "two\n" });
        git("checkout", "--quiet", "master");
        meanwhile?.();
        git("merge", "--quiet", "--no-ff", "-m", "Merge bats", "claude/a");
        return head;
      };
      const pull = (head: string, base = "master") => ({
        number: 5,
        base: { ref: base },
        head: { sha: head },
      });
      const at = (minute: number) => `2026-12-30T21:0${minute}:00Z`;
      const green = { ...checks(1, "pull_request"), created_at: at(5) };
      const tested = (
        head: string,
        {
          runs = [green] as Run[],
          pulls = [pull(head)],
          events = [[{ event: "merged", created_at: at(9) }]],
          on = "push",
        } = {},
      ) => {
        const { status, stdout } = asking(["tested-in"], { [head]: runs }, undefined, {
          answers: {
            [`repos/o/r/commits/${head}/pulls?per_page=100`]: pulls,
            ...Object.fromEntries(
              events.map((page, i) => [
                `repos/o/r/issues/5/events?per_page=100&page=${i + 1}`,
                page,
              ]),
            ),
          },
          env: { GITHUB_EVENT_NAME: on },
        });
        // It never stops a workflow, which then runs everything.
        expect(status).toBe(0);
        if (stdout) expect(stdout).toBe(`tested-in=${head}\n`);
        return stdout !== "";
      };

      it("names the commit that passed", () => {
        const head = brings();
        expect(tested(head)).toBe(true);
        expect(tested(head, { on: "pull_request" })).toBe(false);
        expect(tested(head, { on: "workflow_dispatch" })).toBe(false);
      });

      it("names none when something else was merged, even if the files are the same again", () => {
        const head = brings(() => {
          commit("Else", { "src/else.ts": "else\n" });
          git("rm", "--quiet", "src/else.ts");
          git("commit", "--quiet", "-m", "Not so");
        });
        expect(git("diff", head, "HEAD")).toBe("");
        expect(tested(head)).toBe(false);
      });

      it("names none unless every check of the newest run is green", () => {
        const head = brings();
        const going = { ...green, jobs: [passed("lint"), { name: "build", status: "queued" }] };
        for (const runs of [
          [],
          [going],
          [{ ...green, jobs: [passed("lint")] }],
          [checks(1, "pull_request", "failure")],
          [green, checks(2, "pull_request", "cancelled")],
          [checks(1, "push")],
        ])
          expect(tested(head, { runs })).toBe(false);
      });

      it("names none when the checks can have been those of another merge", () => {
        const head = brings();
        expect(tested(head, { pulls: [] })).toBe(false);
        expect(tested(head, { pulls: [pull(head, "next")] })).toBe(false);
        expect(tested(head, { pulls: [pull(head), pull(head, "next")] })).toBe(false);
      });

      describe.each(["base_ref_changed", "automatic_base_change_succeeded"])(
        "into master, after it pointed at another branch (%s)",
        (event) => {
          const moved = (minute: number) => ({ event, created_at: at(minute) });
          const labels = Array(100).fill({ event: "labeled", created_at: at(9) });

          it("names the commit when the checks started well after that", () => {
            const head = brings();
            expect(tested(head, { events: [[moved(3)]] })).toBe(true);
            expect(tested(head, { events: [labels, [moved(3)]] })).toBe(true);
          });

          it("names none when they can be from before", () => {
            const head = brings();
            expect(tested(head, { events: [[moved(4)]] })).toBe(false);
            expect(tested(head, { events: [[moved(1), moved(6)]] })).toBe(false);
            expect(tested(head, { events: [labels, [moved(6)]] })).toBe(false);
            // The next page can't be read.
            expect(tested(head, { events: [labels] })).toBe(false);
          });
        },
      );

      describe("with the 3D tests, which somebody starts by hand on the branch", () => {
        const byHand = (head: string, runs: Run[], on = "push") => {
          const { status, stdout } = asking(["tested-in", "playwright-3d.yml"], {}, undefined, {
            answers: {
              [`repos/o/r/actions/workflows/playwright-3d.yml/runs?event=workflow_dispatch&head_sha=${head}&per_page=100`]:
                { workflow_runs: runs.map(({ id, conclusion }) => ({ id, conclusion })) },
              ...Object.fromEntries(
                runs.map(({ id, jobs }) => [
                  `repos/o/r/actions/runs/${id}/jobs?per_page=100`,
                  { jobs },
                ]),
              ),
            },
            env: { GITHUB_EVENT_NAME: on },
          });
          expect(status).toBe(0);
          if (stdout) expect(stdout).toBe(`tested-in=${head}\n`);
          return stdout !== "";
        };
        const passes = checks(1, "workflow_dispatch");

        it("names the commit when one run passed", () => {
          const head = brings();
          expect(byHand(head, [passes])).toBe(true);
          expect(byHand(head, [checks(2, "workflow_dispatch", "failure"), passes])).toBe(true);
          expect(byHand(head, [passes], "workflow_dispatch")).toBe(false);
        });

        it("names none when it failed, was never started or left its tests out", () => {
          const head = brings();
          const skipped = { name: "3D (all)", status: "completed", conclusion: "skipped" };
          expect(byHand(head, [])).toBe(false);
          expect(byHand(head, [checks(1, "workflow_dispatch", "failure")])).toBe(false);
          expect(byHand(head, [{ ...passes, jobs: [passed("needed"), skipped] }])).toBe(false);
        });

        it("names none when master had something else", () => {
          const head = brings(() => commit("Else", { "src/else.ts": "else\n" }));
          expect(byHand(head, [passes])).toBe(false);
        });
      });

      it("names none for the cut of a release, which can pass without a test", () => {
        git("checkout", "--quiet", "-b", "release/1.2.0");
        expect(run("cut").stderr).toBe("");
        const head = commit("Release 1.2.0", {});
        git("checkout", "--quiet", "master");
        git("merge", "--quiet", "--no-ff", "-m", "Merge the release", "release/1.2.0");
        expect(tested(head)).toBe(false);
      });

      it("names none for a commit that is no merge, or when GitHub doesn't answer", () => {
        const { stdout } = asking(["tested-in"], {}, undefined, {
          answers: {},
          env: { GITHUB_EVENT_NAME: "push" },
        });
        expect(stdout).toBe("");
        brings();
        const { status, stderr } = asking(["tested-in"], {}, undefined, {
          answers: {},
          env: { GITHUB_EVENT_NAME: "push" },
        });
        expect(status).toBe(0);
        expect(stderr).toContain("so everything runs");
      });
    });

    describe("which is only the cut of a release", () => {
      /** Cuts a release with yarn release's own script, and lets a test add something to it. */
      const cutAfter = (change?: () => void) => {
        commit("Bats", {
          ".changes/bats.md": "---\nlevel: patch\n---\n\n- Clubs.\n- Balls.\n",
          ".changes/README.md": "# Notes\n",
        });
        const tested = git("rev-parse", "HEAD");
        git("checkout", "--quiet", "-b", "release/1.2.0");
        expect(run("cut").stderr).toBe("");
        change?.();
        commit("Release 1.2.0", {});
        return tested;
      };
      const edit = (file: string, from: string, to: string) => {
        expect(read(file)).toContain(from);
        writeFileSync(join(work, file), read(file).replace(from, to));
      };
      const reuses = (tested: string, runs = [checks(1, "push")]) => {
        const { status, stdout } = asking(["passed-on"], { [tested]: runs });
        // It never stops a workflow, which then runs everything.
        expect(status).toBe(0);
        if (stdout) expect(stdout).toBe(`passed-on=${tested}\n`);
        return stdout !== "";
      };

      it("has nothing left to test, neither in the pull request nor once merged", () => {
        const tested = cutAfter();
        expect(reuses(tested)).toBe(true);
        git("checkout", "--quiet", "master");
        git("merge", "--quiet", "--no-ff", "-m", "Merge the release", "release/1.2.0");
        expect(reuses(tested)).toBe(true);
      });

      it("may have its lines in another order", () => {
        const tested = cutAfter(() =>
          edit(CHANGELOG, "- Hats.\n- Clubs.\n- Balls.\n", "- Balls.\n- Hats.\n- Clubs.\n"),
        );
        expect(reuses(tested)).toBe(true);
      });

      it.each<[string, () => void]>([
        ["a changed line", () => edit(CHANGELOG, "- Hats.", "- Caps.")],
        ["a missing line", () => edit(CHANGELOG, "- Hats.\n", "")],
        ["a change to an older release", () => edit(CHANGELOG, "- Bats.", "- Gloves.")],
        ["a change above the releases", () => edit(CHANGELOG, "# New", "# Old")],
        [
          "the release below an older one",
          () => {
            const [top, added, old] = read(CHANGELOG).split(/^(?=## )/m);
            writeFileSync(join(work, CHANGELOG), `${top}${old}\n${added.trimEnd()}\n`);
          },
        ],
        ["more in package.json", () => edit("package.json", "{\n", '{\n  "type": "module",\n')],
        ["code", () => edit("src/a.ts", "one", "two")],
        ["a new file", () => writeFileSync(join(work, "src/b.ts"), "b\n")],
        ["a deleted file", () => rmSync(join(work, "src/a.ts"))],
        ["the notes' README gone", () => rmSync(join(work, ".changes/README.md"))],
        [
          "a note left waiting",
          () => writeFileSync(join(work, ".changes/bats.md"), note("patch", "Clubs.")),
        ],
      ])("runs everything with %s", (_what, change) => {
        expect(reuses(cutAfter(change))).toBe(false);
      });

      it("runs everything unless master itself has passed every check", () => {
        const tested = cutAfter();
        const going = checks(1, "push");
        going.jobs[1] = { name: "build", status: "in_progress", conclusion: null };
        expect(reuses(tested, [])).toBe(false);
        expect(reuses(tested, [going])).toBe(false);
        expect(reuses(tested, [{ ...going, jobs: [passed("lint")] }])).toBe(false);
        expect(reuses(tested, [checks(1, "push", "failure")])).toBe(false);
        // The newest run counts.
        expect(reuses(tested, [checks(1, "push"), checks(2, "push", "cancelled")])).toBe(false);
        // A pull request can have skipped some.
        expect(reuses(tested, [checks(1, "pull_request")])).toBe(false);
      });

      it("runs everything when GitHub doesn't answer", () => {
        cutAfter();
        const { status, stdout, stderr } = asking(["passed-on"], {});
        expect([status, stdout]).toEqual([0, ""]);
        expect(stderr).toContain("so everything runs");
      });

      it("runs everything when master got something else since the cut", () => {
        const tested = cutAfter();
        git("checkout", "--quiet", "master");
        const since = commit("Else", { "src/else.ts": "else\n" });
        git("merge", "--quiet", "--no-ff", "-m", "Merge the release", "release/1.2.0");
        const { stdout } = asking(["passed-on"], { [tested]: [checks(1, "push")], [since]: [] });
        expect(stdout).toBe("");
      });
    });
  });
});
