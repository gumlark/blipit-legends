import { expect, type Page } from "@playwright/test";

import {
  disableAnimations,
  importHistoryFixture,
  importTeamsFixture,
  playerRowButton,
  resetAppState,
} from "../../utils/helpers";
import { pageTest as test } from "../../utils/helpers.pages";

/**
 * Pictures of the career stats pages: desktop Chrome and iPhone Safari, all six devices with
 * @every-screen. Up to 5% of a picture may differ, so the numbers are checked in
 * career-stats.spec.ts.
 *
 * Baselines must be regenerated inside the CI Docker container
 * (mcr.microsoft.com/playwright:v1.58.2-noble) — never run
 * `yarn test:e2e:update-snapshots` locally.
 */

// Capture the full route, preserving the selected tab on screens with an internal scroller.
async function expectCareerPage(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("global-header")).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveScreenshot(name, {
    fullPage: true,
    maxDiffPixelRatio: 0.05,
    timeout: 20_000,
  });
}

test.beforeEach(async ({ page }) => resetAppState(page));

test("the career pages before the first game", async ({ page }) => {
  await page.goto("/stats");
  await expect(page.getByTestId("career-stats-no-teams")).toBeVisible();
  await disableAnimations(page);
  await expectCareerPage(page, "career-stats-empty.png");

  await page.goto("/stats/unknown_team/players/smoke_test_player");
  await expect(page.getByTestId("player-card")).toContainText("No games yet");
  await disableAnimations(page);
  await expectCareerPage(page, "player-career-empty.png");
});

test.describe("with three games", () => {
  test.beforeEach(async ({ page }) => {
    await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
    await importHistoryFixture(page, "team-summary-history.json");
    await page.goto("/stats");
    const teams = page.getByTestId("career-stats-team-select");
    await expect(teams.locator('option[value="e2e_summary_team"]')).toBeAttached();
    await teams.selectOption("e2e_summary_team");
    // The summary can appear for any team.
    await expect(page.getByTestId("summary-wl")).toHaveText("2-1");
    await disableAnimations(page);
  });

  test("the team's summary, leaders and batters", { tag: "@every-screen" }, async ({ page }) => {
    await page.getByTestId("career-stats-batting-tab").click();
    await expect(playerRowButton(page, "J. Qualify")).toBeVisible();
    await expectCareerPage(page, "career-stats-team-summary-batting.png");
  });

  test("the pitchers, and the pages of a batter and a pitcher", async ({ page }) => {
    await page.getByTestId("career-stats-pitching-tab").click();
    await expect(playerRowButton(page, "A. Starter")).toBeVisible();
    await expectCareerPage(page, "career-stats-team-summary-pitching.png");

    for (const [player, picture] of [
      ["e2e_batter_qualify", "player-career-batter-only.png"],
      ["e2e_pitcher_starter", "player-career-pitcher-only.png"],
    ]) {
      await page.goto(`/stats/e2e_summary_team/players/${player}`);
      await expect(page.getByRole("table", { name: /by season/ })).toBeVisible();
      await disableAnimations(page);
      await expectCareerPage(page, picture);
    }
  });
});
