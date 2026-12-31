import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/**/types.ts", "src/**/index.ts", "src/testing/**"],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      // The integration tests run the real physics, and have no part in this.
      thresholds: { lines: 12, functions: 87, branches: 85, statements: 12 },
    },
  },
});
