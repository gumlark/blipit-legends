import { expect, type Page, test } from "@playwright/test";

import {
  disableAnimations,
  pauseGame,
  resetAppState,
  saveCurrentGame,
  startGameViaPlayBall,
  waitForLogLines,
} from "../../utils/helpers";

/**
 * Pictures of a game's panels: desktop Chrome and iPhone Safari, and all six devices with
 * @every-screen. The seed and the wait for a number of lines keep the numbers the same each time.
 */

const LIMIT = { maxDiffPixelRatio: 0.05 };

const openGame = async (page: Page) => {
  await resetAppState(page);
  await disableAnimations(page);
  await startGameViaPlayBall(page, { seed: "visual-stats1", pacing: "fast" });
  await waitForLogLines(page, 8);
  await pauseGame(page);
};

test("the stats table on every screen", { tag: "@every-screen" }, async ({ page }) => {
  await openGame(page);
  await expect(page.getByTestId("player-stats-panel")).toHaveScreenshot(
    "player-stats-panel.png",
    LIMIT,
  );
});

test("the line score, the teams' tabs, a chosen batter and the saves", async ({ page }) => {
  await openGame(page);
  await expect(page.getByTestId("score-table")).toHaveScreenshot("scoreboard-in-game.png", LIMIT);
  await expect(page.getByTestId("team-tab-bar")).toHaveScreenshot("team-tab-bar.png", LIMIT);

  const stats = page.getByTestId("player-stats-panel");
  await page.getByTestId("batter-row-1").click();
  await expect(stats.getByRole("button", { name: "Clear player selection" })).toBeVisible();
  await expect(stats).toHaveScreenshot("player-stats-panel-selected.png", LIMIT);

  await saveCurrentGame(page);
  await expect(page.getByTestId("saves-modal")).toHaveScreenshot("saves-modal-with-save.png", {
    ...LIMIT,
    // The time changes on every run.
    mask: [page.getByTestId("slot-date")],
  });
});
