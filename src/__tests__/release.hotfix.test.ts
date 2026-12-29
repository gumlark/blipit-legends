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

describe.each(["master", "main"])("a hotfix, in a real repository on %s", (trunk) => {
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
  const run = (...args: string[]) =>
    spawnSync("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args], {
      cwd: work,
      env,
      encoding: "utf8",
    });
  const note = (level: string, line: string) => `---\nlevel: ${level}\n---\n\n- ${line}\n`;
  const schema = (version: number) =>
    `const teams: RxJsonSchema<Team> = {\n  version: ${version},\n};\n`;
  const branches = () => git("ls-remote", "--heads", "origin");

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "hotfix-"));
    work = join(home, "work");
    mkdirSync(work);
    execFileSync("git", ["init", "--quiet", "--bare", "-b", trunk, join(home, "origin")], { env });
    git("init", "--quiet", "-b", trunk);
    git("remote", "add", "origin", join(home, "origin"));
    const live = commit("Release 1.1.0", {
      "package.json": '{\n  "version": "1.1.0"\n}\n',
      [CHANGELOG]: "# New\n\n## 1.1.0\n\n- Bats.\n",
      "src/teams/schema.ts": schema(1),
      "src/a.ts": "one\n",
    });
    git("tag", "v1.1.0");
    git("push", "--quiet", "origin", trunk, "v1.1.0");
    git("commit", "--quiet", "--allow-empty", "-m", `Live: ${live.slice(0, 7)}`);
    git("push", "--quiet", "origin", "HEAD:production");
    git("reset", "--quiet", "--hard", live);
    commit("Not ready", { "src/new.ts": "new\n", ".changes/new.md": note("minor", "Hats.") });
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));

  const onMaster = (title: string, files: Record<string, string>): string => {
    const made = commit(title, files);
    git("push", "--quiet", "origin", trunk);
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
    git("checkout", "--quiet", trunk);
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
      git("checkout", "--quiet", trunk);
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
    git("checkout", "--quiet", trunk);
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
    ["isn't on master", () => commit("Mine", { "src/a.ts": "x\n" }), `isn't on ${trunk}`],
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

  it("doesn't take a branch with a new name for a release", () => {
    git("tag", "-d", "v1.1.0");
    const { status, stdout } = run("decide", "0".repeat(40));
    expect({ status, stdout }).toEqual({ status: 0, stdout: "release=false\n" });
  });

  it("goes on when the main branch gets another name", () => {
    const made = fix();
    const renamed = trunk === "main" ? "master" : "main";
    execFileSync("git", ["branch", "-m", trunk, renamed], { cwd: join(home, "origin"), env });
    expect(run("take", made)).toMatchObject({ status: 0, stderr: "" });
    expect(run("can-cut", "1.1.1", "hotfix")).toMatchObject({ status: 0, stderr: "" });
  });

  it("refuses a merge", () => {
    git("checkout", "--quiet", "-b", "side");
    commit("Side", { "src/b.ts": "b\n" });
    git("checkout", "--quiet", trunk);
    git("merge", "--quiet", "--no-ff", "-m", "Merge side", "side");
    git("push", "--quiet", "origin", trunk);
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
});
