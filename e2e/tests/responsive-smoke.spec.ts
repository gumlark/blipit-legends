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
  for (const field of ["seed-input", "play-ball-button"])
    await expect(page.getByTestId(field), field).toBeInViewport({ ratio: 1 });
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
