import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Whole games take a while, above all with coverage counted.
    testTimeout: 600_000,
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/contract/**", "./vitest.setup.ts", "src/index.ts"],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      // Real physics is checked by the integration tests, which have no part in this.
      thresholds: { lines: 88, functions: 90, branches: 85, statements: 88 },
    },
  },
});
