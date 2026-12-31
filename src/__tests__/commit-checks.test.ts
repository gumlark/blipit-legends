import { describe, expect, it } from "vitest";

import { checksFor, splitTests } from "../../scripts/commit-checks.mjs";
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

  it("runs every unit test, and leaves only the integration tests to GitHub", () => {
    expect(splitTests(["src/a.test.ts", "src/b.integration.test.ts", "src/c.test.tsx"])).toEqual({
      now: ["src/a.test.ts", "src/c.test.tsx"],
      later: ["src/b.integration.test.ts"],
    });
  });

  it("leaves them to a check that runs on GitHub for a change in the app or a package", () => {
    for (const file of ["src/index.tsx", "packages/engine/src/index.ts", "src/a.test.ts"]) {
      expect(whatToCheck([file]).integration).toBe("changed");
    }
  });
});
