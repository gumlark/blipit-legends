import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@blipit/league",
        replacement: fileURLToPath(new URL("../league/src/index.ts", import.meta.url)),
      },
      {
        find: /^@blipit\/league\/(.*)$/,
        replacement: fileURLToPath(new URL("../league/src/$1", import.meta.url)),
      },
    ],
  },
  test: {
    // Some tests pose thousands of bodies, which takes GitHub's machines longer than five seconds.
    testTimeout: 60_000,
    environment: "happy-dom",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/*.testHelper.ts", "src/**/types.ts"],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      // Integration and browser tests cover much of the drawing code, and have no part in this.
      thresholds: { lines: 62, functions: 68, branches: 85, statements: 62 },
    },
  },
});
