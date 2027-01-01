import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/types.ts"],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      thresholds: { lines: 11, functions: 22, branches: 80, statements: 11 },
    },
  },
});
