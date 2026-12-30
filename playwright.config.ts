import { defineConfig, devices } from "@playwright/test";

import { introSeenAt } from "./e2e/utils/studioIntro";

const isCI = !!process.env.CI;
const takeScreenshots = !!process.env.PLAYWRIGHT_SCREENSHOTS;
const recordDatabase = !!process.env.RECORD_DATABASE;

// In CI most 3D Broadcast specs draw without a graphics card, which is slow. They have their own
// project and their own workflow (playwright-3d.yml), so the other tests don't wait for them.
const BROADCAST_3D = "**/broadcast{,-*}.spec.ts";

export default defineConfig({
  testDir: "./e2e/tests",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 4 : undefined,
  timeout: 90_000,
  // How long to look for something that has not happened, not how fast it has to be: a check goes on
  // the moment it holds. GitHub's machines are at times several times slower than ours.
  expect: { timeout: 20_000 },
  // In CI: each shard writes a blob report; the merge-reports job combines them
  // into a single HTML report (playwright-report-merged artifact, 14-day retention).
  // "list" prints each test with its seconds as it finishes, which shows what makes a run slow, and
  // failures surface during the run rather than only at the end.  This lets
  // you start fixing the first failing test while remaining shards are still
  // running, instead of waiting for the full shard to complete.
  reporter: isCI
    ? [["github"], ["blob"], ["list"]]
    : [["line"], ["json", { outputFile: "playwright-report/report.json" }]],
  use: {
    baseURL: "http://localhost:5173",
    // On a Mac of GitHub's: the full Chromium with the machine's graphics.
    ...(process.env.E2E_MAC_GRAPHICS && {
      launchOptions: { channel: "chromium", args: ["--use-angle=metal"] },
    }),
    // Standard projects follow the Classic scoreboard, including direct league and save routes.
    storageState: introSeenAt("http://localhost:5173", [
      { name: "gameView", value: JSON.stringify("classic") },
    ]),
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    // Recording every test, only to throw nearly all videos away, took a third of the time.
    video: isCI ? "on-first-retry" : "retain-on-failure",
  },
  projects: [
    // ── Determinism tests ──────────────────────────────────────────────────
    // Run only on desktop Chromium: these tests verify PRNG reproducibility,
    // not viewport behaviour.  Each test spawns two sequential fresh browser
    // contexts, so running on all 6 device projects would be very slow and
    // add no additional value.
    {
      name: "determinism",
      testMatch: "**/determinism.spec.ts",
      grepInvert: /@flaky/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },

    // ── Screenshots (on-demand only) ──────────────────────────────────────
    // Run manually to regenerate docs/screenshots/:
    //   PLAYWRIGHT_SCREENSHOTS=1 npx playwright test --project=screenshots
    // Excluded from normal local runs and CI unless the env var is set.
    ...(takeScreenshots
      ? [
          {
            name: "screenshots",
            testMatch: "**/take-screenshots.spec.ts",
            use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
          },
        ]
      : []),

    // ── Database recording (on-demand only) ───────────────────────────────
    // See e2e/tests/record-database.spec.ts for when and how to run it.
    ...(recordDatabase
      ? [
          {
            name: "record-database",
            testMatch: "**/record-database.spec.ts",
            use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
          },
        ]
      : []),

    // ── 3D Broadcast ───────────────────────────────────────────────────────
    // Chromium only: the specs set their own viewports to cover phones and tablets.
    {
      name: "broadcast",
      testMatch: BROADCAST_3D,
      grepInvert: /@flaky/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        // No saved view. Exercise the real default or choose a view in the test.
        storageState: introSeenAt("http://localhost:5173"),
      },
    },

    // Tests tagged @once-per-engine come out the same on every device: they set their own screen
    // size, or check saved games. They run in "desktop" (Chrome) and "iphone-15" (Safari) only.
    // ── All other tests ────────────────────────────────────────────────────
    {
      name: "desktop",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // Static project routing for formerly runtime-skipped tests.
      grepInvert: /@mobile-only|@iphone-15-only|@flaky/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "tablet",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/engine.spec.ts",
        "**/batting-stats.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // Tablet excludes desktop-, chromium-, iPhone-15-, and phone-only tests.
      grepInvert:
        /@desktop-only|@chromium-only|@iphone-15-only|@mobile-only|@once-per-engine|@flaky/,
      use: { ...devices["iPad (gen 7)"], viewport: { width: 820, height: 1180 } },
    },
    {
      name: "iphone-15-pro-max",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/engine.spec.ts",
        "**/batting-stats.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // Pro Max runs mobile tests, but not desktop/chromium/iPhone-15-specific ones.
      grepInvert: /@desktop-only|@chromium-only|@iphone-15-only|@once-per-engine|@flaky/,
      use: { ...devices["iPhone 15 Pro Max"] },
    },
    {
      name: "iphone-15",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/engine.spec.ts",
        "**/batting-stats.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // iPhone 15 is the only project that runs @iphone-15-only snapshots.
      grepInvert: /@desktop-only|@chromium-only|@flaky/,
      use: { ...devices["iPhone 15"] },
    },
    {
      name: "pixel-7",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/engine.spec.ts",
        "**/batting-stats.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // Pixel runs mobile and chromium tests, but excludes desktop/iPhone-15-specific ones.
      grepInvert: /@desktop-only|@iphone-15-only|@once-per-engine|@flaky/,
      use: { ...devices["Pixel 7"] },
    },
    {
      name: "pixel-5",
      testIgnore: [
        BROADCAST_3D,
        "**/determinism.spec.ts",
        "**/engine.spec.ts",
        "**/batting-stats.spec.ts",
        "**/metrics-baseline.spec.ts",
        "**/record-database.spec.ts",
        "**/take-screenshots.spec.ts",
      ],
      // Pixel runs mobile and chromium tests, but excludes desktop/iPhone-15-specific ones.
      grepInvert: /@desktop-only|@iphone-15-only|@once-per-engine|@flaky/,
      use: { ...devices["Pixel 5"] },
    },
  ],
  // Serve the production build for stable, dev-mode-free E2E tests.
  // Run `yarn build` first locally if dist/ is stale.
  webServer: {
    command: "npx vite preview --port 5173",
    url: "http://localhost:5173",
    reuseExistingServer: !isCI,
    stdout: "ignore",
    stderr: "pipe",
    timeout: 120_000,
  },
});
