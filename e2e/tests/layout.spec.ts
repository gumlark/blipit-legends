import { expect, type Page, test } from "@playwright/test";

import { disableAnimations, loadFixture, pauseGame } from "../utils/helpers";

/**
 * Game-layout visual regression snapshots.
 *
 * Each screenshot includes the header, side margins and game controls
 * together at one of these viewport sizes.
 *
 *   - Mobile portrait  (390 × 844)
 *   - Tablet portrait  (820 × 1180)
 *   - Tablet landscape (1368 × 912)
 *   - Desktop          (1280 × 800)
 *   - Large desktop    (1728 × 1117)
 *
 * All tests are restricted to the "desktop" project to avoid multiplying CI
 * time — viewport behavior is independent of the Playwright browser device
 * preset.  The snapshots are named after the viewport so the filename clearly
 * identifies which layout is under test.
 *
 * Non-visual assertions verify:
 *  - The game container fills a large portion of the viewport width on
 *    tablet/desktop (no tiny centered island with huge black margins).
 *  - The field container is visible and has a non-trivial bounding box.
 *  - There is no horizontal page overflow.
 */

type Viewport = { width: number; height: number };

/**
 * Waits for the locator's bounding-box height to remain stable for
 * `stableChecks` consecutive polls spaced `intervalMs` apart.
 *
 * Heights are compared with a 1-pixel tolerance to avoid false instability
 * from sub-pixel rounding between polls.  Both `streak < stableChecks` and
 * `attempts < maxAttempts` are checked in the loop condition so the loop
 * exits cleanly on either termination.  Throws a clear error — including the
 * last measured height — if the element is not found or never becomes stable.
 */
async function waitForStableHeight(
  page: Page,
  selector: string,
  stableChecks = 4,
  intervalMs = 400,
  maxAttempts = 40,
): Promise<void> {
  let lastHeight = -1;
  let streak = 0;
  let attempts = 0;
  while (streak < stableChecks && attempts < maxAttempts) {
    attempts++;
    const box = await page.locator(selector).first().boundingBox();
    if (box === null || box.height <= 0) {
      throw new Error(`waitForStableHeight: element "${selector}" is not visible or has no height`);
    }
    const h = Math.round(box.height);
    if (Math.abs(h - lastHeight) <= 1) {
      streak++;
    } else {
      lastHeight = h;
      streak = 0;
    }
    await page.waitForTimeout(intervalMs);
  }
  if (streak < stableChecks) {
    throw new Error(
      `waitForStableHeight: layout did not stabilise for "${selector}" after ${maxAttempts} attempts (last height: ${lastHeight}px)`,
    );
  }
}

async function waitForStableBox(
  page: Page,
  testId: string,
  stableChecks = 4,
  intervalMs = 400,
  maxAttempts = 40,
): Promise<void> {
  let last: { x: number; y: number; width: number; height: number } | null = null;
  let streak = 0;

  for (let attempts = 0; attempts < maxAttempts && streak < stableChecks; attempts++) {
    const box = await page.getByTestId(testId).boundingBox();
    if (box === null) {
      throw new Error(`waitForStableBox: element "${testId}" is not visible`);
    }
    const rounded = {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    };
    if (
      last !== null &&
      Math.abs(rounded.x - last.x) <= 1 &&
      Math.abs(rounded.y - last.y) <= 1 &&
      Math.abs(rounded.width - last.width) <= 1 &&
      Math.abs(rounded.height - last.height) <= 1
    ) {
      streak++;
    } else {
      last = rounded;
      streak = 0;
    }
    await page.waitForTimeout(intervalMs);
  }

  if (streak < stableChecks) {
    throw new Error(
      `waitForStableBox: element "${testId}" did not stabilise after ${maxAttempts} attempts`,
    );
  }
}

/**
 * Wait for the whole captured game surface to settle after pausing and
 * settling the game details. Checking only `main` can pass between separate
 * React/layout updates, leaving the field, score bug or transport at an
 * older/different position when the screenshot is taken.
 */
async function waitForStableSnapshot(page: Page): Promise<void> {
  await waitForStableHeight(page, "main");
  for (const id of ["field-view", "broadcast-scorebug", "broadcast-transport"]) {
    await expect(page.getByTestId(id)).toBeVisible();
    await waitForStableBox(page, id);
  }

  // Give the browser two painted frames to apply the final layout and
  // replace all CSS/layout-driven position updates before Playwright captures.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

async function waitForExactStableGameState(page: Page, count: number): Promise<void> {
  const playsOnly = page.getByRole("button", { name: "Show plays only" });
  if (await playsOnly.isVisible()) await playsOnly.click();
  await expect(page.getByTestId("play-lines").locator("> *")).toHaveCount(count);

  let signature = "";
  let streak = 0;
  for (let attempts = 0; attempts < 20 && streak < 4; attempts++) {
    const current = await page.evaluate(() => {
      const log = document.querySelector('[data-testid="play-lines"]');
      const score = document.querySelector('[data-testid="broadcast-scorebug"]');
      const inning = document.querySelector('[data-testid="bug-inning"]');
      const lines = Array.from(log?.children ?? [], (line) => line.textContent?.trim() ?? "");
      return JSON.stringify({
        lines,
        inning: inning?.textContent?.trim() ?? "",
        score: score?.textContent?.trim() ?? "",
      });
    });
    const { lines } = JSON.parse(current) as { lines: string[] };
    streak = lines.length === count ? (current === signature ? streak + 1 : 1) : 0;
    signature = current;
    await page.waitForTimeout(200);
  }
  if (streak < 4) {
    throw new Error(`game state did not stabilise at exactly ${count} saved play lines`);
  }
}

/**
 * Load a fixed, paused game and wait for its saved plays.
 */
async function openGame(page: Page): Promise<void> {
  // Fixed state is more stable than waiting for 30 live pitches: autoplay can
  // advance between the count assertion and pause, producing a different
  // inning/log/runner state from run to run.
  await loadFixture(page, "pr-regression-inning8-save.json", "pr-regression-teams.json");
  await disableAnimations(page);
  // This fixture has 21 play-log entries, enough to fill the log's bounded
  // height. It is loaded as a fixed, paused snapshot rather than sampled
  // while autoplay is racing toward a moving count.
  await pauseGame(page);
  await waitForExactStableGameState(page, 21);
}

async function setSize(page: Page, viewport: Viewport): Promise<void> {
  await page.setViewportSize(viewport);
  await waitForStableSnapshot(page);
  // The pause button can scroll the phone’s game a few pixels. Capture its starting position.
  await page
    .locator("main")
    .first()
    .evaluate((main) => main.scrollTo(0, 0));
  await expect(page.getByTestId("global-header")).toBeInViewport({ ratio: 1 });
  for (const id of ["broadcast-scorebug", "field-view", "broadcast-transport"]) {
    await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
  }
}

/** The least of the width that the game takes, and of the height that the field takes. */
const SIZES = [
  { name: "mobile-portrait", width: 390, height: 844 },
  { name: "tablet-portrait", width: 820, height: 1180, ofWidth: 0.75, field: 300 },
  { name: "tablet-landscape", width: 1368, height: 912, ofWidth: 0.85, field: 350 },
  { name: "desktop", width: 1280, height: 800, ofWidth: 0.85, field: 350 },
  { name: "large-desktop", width: 1728, height: 1117, ofWidth: 0.85, field: 400 },
];

test(
  "the game fills a phone, a tablet and a computer",
  { tag: "@desktop-only" },
  async ({ page }) => {
    // Leave time for fixture loading and a settled field on a shared runner.
    test.setTimeout(180_000);
    const { width, height } = SIZES[0];
    await page.setViewportSize({ width, height });
    await openGame(page);
    for (const { name, width, height, ofWidth = 0, field = 0 } of SIZES) {
      await setSize(page, { width, height });
      await expect(page).toHaveScreenshot(`game-layout-${name}.png`, { maxDiffPixelRatio: 0.05 });
      const main = await page.locator("main").first().boundingBox();
      expect(main!.width, name).toBeGreaterThan(width * ofWidth);
      const drawn = await page.getByTestId("field-view").boundingBox();
      expect(drawn!.height, name).toBeGreaterThan(field);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, name).toBeLessThanOrEqual(1);
    }
  },
);
