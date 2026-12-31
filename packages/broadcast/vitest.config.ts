import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

import { LONG_WITHOUT_CONTEXT, LongestFirst } from "../../scripts/longestFirst";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: fromHere("."),
  resolve: {
    alias: [
      { find: "@feat", replacement: fromHere("../../src/features") },
      { find: "@shared", replacement: fromHere("../../src/shared") },
      { find: "@storage", replacement: fromHere("../../src/storage") },
      { find: "@test", replacement: fromHere("../../src/test") },
      { find: /^@blipit\/engine$/, replacement: fromHere("../engine/src/index.ts") },
      { find: /^@blipit\/engine\/(.*)$/, replacement: fromHere("../engine/src/$1") },
      { find: /^@blipit\/league$/, replacement: fromHere("../league/src/index.ts") },
      { find: /^@blipit\/league\/(.*)$/, replacement: fromHere("../league/src/$1") },
    ],
  },
  test: {
    pool: "vmForks",
    poolOptions: { vmForks: { memoryLimit: "2GB" } },
    poolMatchGlobs: LONG_WITHOUT_CONTEXT,
    environment: "happy-dom",
    environmentOptions: { happyDOM: { settings: { disableIframePageLoading: true } } },
    globals: true,
    testTimeout: 60_000,
    sequence: { sequencer: LongestFirst },
    setupFiles: [
      fromHere("../testing/src/setup/react-global.ts"),
      fromHere("../testing/src/setup/crypto-subtle.ts"),
      fromHere("../../src/test/setup.ts"),
      fromHere("../../src/test/no3D.ts"),
    ],
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/**/*.testHelper.ts"],
      // What the unit tests reach. Raise these when a change adds tests, and never lower them.
      thresholds: { lines: 85, functions: 91, branches: 89, statements: 85 },
    },
  },
});
