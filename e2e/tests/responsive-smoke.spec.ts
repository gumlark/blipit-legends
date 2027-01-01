import { expect, test } from "@playwright/test";

import {
  assertFieldAndLogVisible,
  configureNewGame,
  resetAppState,
  startGameViaPlayBall,
} from "../utils/helpers";
import { pageTest as it } from "../utils/helpers.pages";

/** What must be in reach on every screen, tablets included. */
it("a game can be set up without scrolling", { tag: "@every-screen" }, async ({ page }) => {
  await resetAppState(page);
  await configureNewGame(page);
  for (const field of ["seed-input", "play-ball-button"]) {
    const control = page.getByTestId(field);
    await expect(control).toBeVisible();
    // WebKit rounds the intersection to device pixels. Compare the unrounded
    // CSS edges with the viewport and check for clipping by a scroll container.
    await expect
      .poll(
        () =>
          control.evaluate((element) => {
            const { top, bottom, left, right } = element.getBoundingClientRect();
            if (top < 0 || left < 0 || bottom > innerHeight || right > innerWidth) return false;
            for (let parent = element.parentElement; parent; parent = parent.parentElement) {
              const { overflowX, overflowY } = getComputedStyle(parent);
              const box = parent.getBoundingClientRect();
              if (overflowX !== "visible" && (left < box.left || right > box.right)) return false;
              if (overflowY !== "visible" && (top < box.top || bottom > box.bottom)) return false;
            }
            return true;
          }),
        { message: field },
      )
      .toBe(true);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(1);
});

test("a game shows its score, field, log and saves", { tag: "@every-screen" }, async ({ page }) => {
  await startGameViaPlayBall(page, { seed: "responsive1" });
  await assertFieldAndLogVisible(page);
  for (const part of ["log-panel", "saves-button"]) {
    await expect(page.getByTestId(part)).toBeVisible();
    const { width, height } = (await page.getByTestId(part).boundingBox())!;
    expect(Math.min(width, height), part).toBeGreaterThan(0);
  }
});
