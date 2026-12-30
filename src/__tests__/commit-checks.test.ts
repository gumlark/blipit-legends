import { describe, expect, it } from "vitest";

import { checksFor, splitTests } from "../../scripts/commit-checks.mjs";
import long from "../../scripts/long-unit-tests.json";
import slow from "../../scripts/slow-unit-tests.json";
import { whatToCheck } from "../../scripts/what-to-check.mjs";

describe("the checks on every commit", () => {
  it("checks the app, the package and all that use it when a package changes", () => {
    const { types, tests } = checksFor(["packages/scene3d/src/motion/limbs.ts"]);
    expect(tests).toEqual([".", "packages/broadcast", "packages/scene3d"]);
    expect(types).toEqual(tests);
  });

  it("checks the app and what imports from it when the app changes", () => {
    expect(checksFor(["src/router.tsx"])).toEqual({
      types: [".", "e2e", "packages/broadcast"],
      tests: [".", "packages/broadcast"],
    });
  });

  it("only checks the types of the browser tests, which run on GitHub", () => {
    expect(checksFor(["e2e/tests/home.spec.ts", "playwright.config.ts"])).toEqual({
      types: ["e2e"],
      tests: [],
    });
  });

  it("checks each folder once for several files", () => {
    const { tests } = checksFor(["src/router.tsx", "packages/broadcast/src/index.ts", "src/a.ts"]);
    expect(tests).toEqual([".", "packages/broadcast"]);
  });

  it("leaves only the listed tests to GitHub", () => {
    expect(splitTests(["src/a.test.ts", "src/b.test.ts"], { "src/b.test.ts": 50 })).toEqual({
      now: ["src/a.test.ts"],
      later: ["src/b.test.ts"],
    });
  });

  it.each(Object.keys({ ...long, ...slow }))("leaves %s to a check that runs on GitHub", (file) => {
    // The code beside the test, since anything that reaches the test changes at least that much.
    const { packages, unit } = whatToCheck([file.replace(/\.test\.tsx?$/, ".ts")]);
    const folder = file.match(/^packages\/([^/]+)\//)?.[1];
    if (folder) expect(packages).toContain(folder);
    else expect(unit).toBe("all");
  });

  it("leaves a test of the app out only while GitHub runs it for a change in a package", () => {
    const { unit } = whatToCheck(["packages/league/src/index.ts"]);
    expect(unit).toBe("changed");
  });
});
