import { describe, expect, it } from "vitest";

import { deal, listTests, toTryAgain } from "../../scripts/browser-tests.mjs";
import SECONDS from "../../scripts/integration-seconds.json";
import {
  isIntegration,
  isLong,
  listFiles,
  readSeconds,
  split,
  vitestRuns,
} from "../../scripts/integration-tests.mjs";
import { vitestRuns as unitRuns } from "../../scripts/unit-tests.mjs";

const LONG = {
  "src/a.integration.test.ts": 50,
  "packages/broadcast/src/b.integration.test.ts": 40,
  "src/c.integration.test.tsx": 30,
  "src/d.integration.test.ts": 5,
};

describe("the integration tests in parts", () => {
  it("puts every file in one part, and makes the parts about equally long", () => {
    expect(split(LONG, 3)).toEqual([
      ["src/a.integration.test.ts"],
      ["packages/broadcast/src/b.integration.test.ts"],
      ["src/c.integration.test.tsx", "src/d.integration.test.ts"],
    ]);
  });

  it("runs the files of each folder from there, with its own configuration", () => {
    expect(vitestRuns(["1/1", "--changed=HEAD^1"], LONG)).toEqual({
      app: [
        ...["run", "a.integration.test.ts", "c.integration.test.tsx", "d.integration.test.ts"],
        "--changed=HEAD^1",
      ],
      broadcast: ["run", "src/b.integration.test.ts", "--changed=HEAD^1"],
    });
  });

  it("runs only the long ones on master, where the others are counted", () => {
    const { app } = vitestRuns(["1/1", "--long"], LONG);
    expect(app).toEqual(["run", "a.integration.test.ts", "c.integration.test.tsx"]);
    expect(isLong("packages/engine/src/steps/pitching.integration.test.ts", 326)).toBe(false);
  });

  it("runs nothing, rather than everything, for a part without files", () => {
    expect(vitestRuns(["2/2"], { "src/a.integration.test.ts": 50 })).toEqual({});
  });

  it.each([undefined, "", "4/3", "0/3", "long 1/3"])("refuses %j", (part) => {
    expect(() => vitestRuns([part], LONG)).toThrow(/which part/);
  });

  it("finds the files itself, so that one that nobody listed runs too", () => {
    const files = listFiles();
    expect(files.length).toBeGreaterThan(200);
    expect(files.every(isIntegration)).toBe(true);
    expect(Object.keys(readSeconds(["src/new.integration.test.ts"]))).toHaveLength(1);
  });

  it("lists the seconds only of files that are there", () => {
    const listed = Object.entries(readSeconds()).filter(([, seconds]) => seconds !== 4);
    expect(listed.length).toBe(Object.keys(SECONDS).length);
  });
});

describe("the unit tests", () => {
  const long = ["src/a.integration.test.ts", "packages/broadcast/src/b.integration.test.ts"];

  it("run in every folder, without the integration tests", () => {
    const runs = unitRuns(["--reporter=dot"], long);
    expect(Object.keys(runs)).toEqual(
      expect.arrayContaining(["app", "broadcast", "engine", "league", "physics", "scene3d"]),
    );
    for (const args of Object.values(runs)) {
      expect(args).toEqual([
        ...["run", "--exclude=**/*.integration.test.{ts,tsx}", "--reporter=dot"],
      ]);
    }
  });

  it("are counted together with all but the longest integration tests", () => {
    expect(unitRuns(["--count", "app", "broadcast"], long)).toEqual({
      app: ["run", "--coverage", "--exclude=a.integration.test.ts"],
      broadcast: ["run", "--coverage", "--exclude=src/b.integration.test.ts"],
    });
  });

  it("refuse a folder without tests", () => {
    expect(() => unitRuns(["gone"], long)).toThrow(/no unit tests/);
  });
});

describe("the browser tests in parts", () => {
  const spec = (title: string, ...projects: string[]) => ({
    title,
    file: "home.spec.ts",
    tests: projects.map((projectName) => ({ projectName })),
  });
  const report = (title: string) => ({
    suites: [
      {
        title: "home.spec.ts",
        file: "home.spec.ts",
        specs: [spec(title, "desktop", "tablet")],
        suites: [{ title: "Home", file: "home.spec.ts", specs: [spec("starts", "desktop")] }],
      },
    ],
  });

  it("names every test as Playwright's test list does", () => {
    expect(listTests(report("opens"))).toEqual([
      "[desktop] › home.spec.ts › Home › starts",
      "[desktop] › home.spec.ts › opens",
      "[tablet] › home.spec.ts › opens",
    ]);
  });

  it.each(["a › b", " a", "a\nb"])("refuses a name that Playwright would not find: %j", (title) => {
    expect(() => listTests(report(title))).toThrow(/can't find/);
  });

  it("leaves out a group without a name, as Playwright does", () => {
    const group = { title: "", file: "home.spec.ts", specs: [spec("starts", "desktop")] };
    expect(
      listTests({ suites: [{ title: "home.spec.ts", file: "home.spec.ts", suites: [group] }] }),
    ).toEqual(["[desktop] › home.spec.ts › starts"]);
  });

  it("deals every test out once", () => {
    const tests = ["a", "b", "c", "d", "e"];
    const parts = ["1/3", "2/3", "3/3"].map((part) => deal(tests, part));
    expect(parts).toEqual([["a", "d"], ["b", "e"], ["c"]]);
  });

  describe("that failed on one machine", () => {
    const ended = (count: number, status: string, errors: unknown[] = []) => ({
      errors,
      suites: [
        {
          title: "home.spec.ts",
          file: "home.spec.ts",
          specs: Array.from({ length: count }, (_, i) => ({
            title: `test ${i}`,
            file: "home.spec.ts",
            tests: [
              { projectName: "desktop", status },
              { projectName: "tablet", status: "flaky" },
              { projectName: "pixel-7", status: "expected" },
            ],
          })),
        },
      ],
    });

    it("run again on another when they are few", () => {
      expect(toTryAgain(ended(1, "unexpected"))).toEqual(["[desktop] › home.spec.ts › test 0"]);
      expect(toTryAgain(ended(15, "unexpected"))).toHaveLength(15);
    });

    it("don't when they are many, or when something besides a test failed", () => {
      expect(toTryAgain(ended(16, "unexpected"))).toEqual([]);
      expect(toTryAgain(ended(1, "unexpected", [{ message: "No server" }]))).toEqual([]);
      expect(toTryAgain(ended(1, "skipped"))).toEqual([]);
    });
  });

  it.each([undefined, "", "0/3", "4/3", "--project=desktop"])("refuses %j", (part) => {
    expect(() => deal(["a"], part)).toThrow(/which part/);
  });
});
