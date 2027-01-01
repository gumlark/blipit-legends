import { expect, type Locator, type Page, test } from "@playwright/test";

import { loadFirstSave, loadFixture, saveCurrentGame } from "../utils/helpers";

/** Returns the RBI cell text contents for the currently-active tab. */
async function getActiveTabRbiTexts(statsPanel: Locator): Promise<string[]> {
  return statsPanel.locator("tbody tr td:last-child").allTextContents();
}

/**
 * Reads the RBI cells of the stats panel on both tabs of the global TeamTabBar.
 * Returns the combined [away…, home…] RBI text values.
 *
 * Uses the stable `data-testid` attributes on the global tab buttons
 * (`team-tab-away` / `team-tab-home`) that live in the shared TeamTabBar
 * above the stats panel in the log panel.
 */
async function getBothTabsRbi(page: Page, statsPanel: Locator): Promise<string[]> {
  await page.getByTestId("team-tab-away").click();
  const awayTexts = await getActiveTabRbiTexts(statsPanel);
  await page.getByTestId("team-tab-home").click();
  const homeTexts = await getActiveTabRbiTexts(statsPanel);
  return [...awayTexts, ...homeTexts];
}

const HEADERS = ["AB", "H", "BB", "K", "RBI"];

test("runs batted in are shown, and kept when the game is saved and loaded", async ({ page }) => {
  await loadFixture(page, "mid-game-with-rbi.json");
  const statsPanel = page.getByTestId("player-stats-panel");
  for (const name of HEADERS)
    await expect(statsPanel.getByRole("columnheader", { name, exact: true })).toBeVisible();
  const before = await getBothTabsRbi(page, statsPanel);
  expect(before.some((rbi) => Number(rbi) > 0)).toBe(true);

  await saveCurrentGame(page);
  await loadFirstSave(page);
  await expect.poll(() => getBothTabsRbi(page, statsPanel)).toEqual(before);
});
