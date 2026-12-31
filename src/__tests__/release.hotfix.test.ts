import { describe, expect, it } from "vitest";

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
