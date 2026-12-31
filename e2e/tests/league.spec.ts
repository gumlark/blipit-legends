/**
 * End-to-end tests for League Mode v1.
 *
 * All tests are tagged with @league and focus on navigation and page-load
 * verification only — no full season creation flows that require many form steps.
 *
 * Routes under test:
 *   /leagues             → LeaguesHubPage
 *   /leagues/new         → LeagueSetupWizard
 */

import { expect } from "@playwright/test";

import { createAutogenSeason, resetAppState } from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

test.describe("League Mode", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  // ---------------------------------------------------------------------------
  // 1. Home screen — league teaser section is always visible
  // ---------------------------------------------------------------------------

  test("home screen shows the league play teaser section", { tag: "@league" }, async ({ page }) => {
    await expect(page.getByTestId("league-play-teaser")).toBeVisible({ timeout: 15_000 });
  });

  // ---------------------------------------------------------------------------
  // 2. Home → /leagues navigation via "Start a League" button
  // ---------------------------------------------------------------------------

  test(
    "clicking Start a League on the home screen navigates to /leagues",
    { tag: "@league" },
    async ({ page }) => {
      const browseBtn = page.getByTestId("home-browse-leagues-button");
      await expect(browseBtn).toBeVisible({ timeout: 15_000 });
      await browseBtn.click();

      await expect(page).toHaveURL(/\/leagues$/, { timeout: 15_000 });
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // 3. Leagues hub — empty state (fresh app, no seasons, no custom teams)
  // ---------------------------------------------------------------------------

  test(
    "leagues hub shows an empty-state CTA on a fresh app with no seasons",
    { tag: "@league" },
    async ({ page }) => {
      await page.goto("/leagues");

      // The hub container must always be present after loading.
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });

      // As well as the main league setup, the empty page offers two shortcuts,
      // one to build the first team and one to start an all-autogen season.
      await expect(page.getByTestId("hub-build-first-team")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("hub-start-autogen")).toBeVisible({ timeout: 10_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // 4. Leagues hub — "Set up a season" navigates to wizard
  // ---------------------------------------------------------------------------

  test(
    "clicking Set up a season navigates to /leagues/new",
    { tag: "@league" },
    async ({ page }) => {
      await page.goto("/leagues");
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });

      await page.getByTestId("hub-start-autogen").click();

      await expect(page).toHaveURL(/\/leagues\/new/, { timeout: 15_000 });
      await expect(page.getByRole("button", { name: /next →/i })).toBeVisible({ timeout: 15_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // 5. Setup wizard loads at /leagues/new
  // ---------------------------------------------------------------------------

  test(
    "navigating to /leagues/new shows the league setup wizard",
    { tag: "@league" },
    async ({ page }) => {
      await page.goto("/leagues/new");

      const next = page.getByTestId("wizard-next-button");
      await expect(next).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("global-header")).toBeVisible();
      await next.press("Escape");
      await expect(page).toHaveURL(/\/leagues$/);
    },
  );

  // ---------------------------------------------------------------------------
  // 6. Setup wizard can be dismissed — close button returns to leagues hub
  // ---------------------------------------------------------------------------

  test(
    "closing the setup wizard navigates back to /leagues",
    { tag: "@league" },
    async ({ page }) => {
      // Arrive at the wizard from the hub so the history stack has /leagues in it.
      await page.goto("/leagues");
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });

      await page.getByTestId("hub-start-autogen").click();
      await expect(page.getByRole("button", { name: /next →/i })).toBeVisible({ timeout: 15_000 });

      const closeBtn = page
        .getByTestId("league-setup-wizard")
        .getByRole("button", { name: "Close" });
      await expect(closeBtn).toBeVisible({ timeout: 10_000 });
      await closeBtn.click();

      // After closing, the browser should navigate back to the leagues hub.
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // 7. Direct URL navigation — /leagues renders the hub
  // ---------------------------------------------------------------------------

  test(
    "navigating directly to /leagues renders the leagues hub page",
    { tag: "@league" },
    async ({ page }) => {
      await page.goto("/leagues");

      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // 8. The header logo returns to the home screen from Leagues
  // ---------------------------------------------------------------------------

  test(
    "the logo on the leagues hub returns to the home screen",
    { tag: "@league" },
    async ({ page }) => {
      // Build the history stack: home → /leagues.
      await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
      const browseBtn = page.getByTestId("home-browse-leagues-button");
      await browseBtn.click();
      await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });

      await expect(page.getByRole("button", { name: /back to home/i })).toHaveCount(0);
      const homeLogo = page.getByRole("link", {
        name: "BlipIt Baseball Legends Home",
        exact: true,
      });
      await expect(homeLogo).toBeVisible({ timeout: 10_000 });
      await homeLogo.click();

      await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
    },
  );

  // ---------------------------------------------------------------------------
  // Skipped games are played away from the page
  // ---------------------------------------------------------------------------

  // In Safari too: a worker that can't start there would go unnoticed, as the page plays instead.
  test("skipped games are played in one worker", { tag: "@league" }, async ({ page }) => {
    const warnings: string[] = [];
    page.on("console", (message) => {
      if (/played on the page/.test(message.text())) warnings.push(message.text());
    });
    await createAutogenSeason(page);
    const started = page.waitForEvent("worker", (worker) => /playSkippedGames/.test(worker.url()));
    await page.getByTestId("simulate-day-button").click();
    const worker = await started;
    await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });
    expect(warnings).toEqual([]);
    expect(page.workers()).toContain(worker);
  });

  test(
    "skipped games are played on the page when the worker can't be loaded",
    { tag: ["@league", "@desktop-only"] },
    async ({ page, context }) => {
      await context.route(/playSkippedGames/, (route) => route.abort());
      await createAutogenSeason(page);
      await page.goto(`${page.url()}/schedule`);
      // Two games in a row show that the page doesn't wait for the worker again.
      const waiting = page.locator('[data-testid^="simulate-game-"]');
      await expect(waiting.first()).toBeVisible({ timeout: 15_000 });
      const open = await waiting.count();
      for (const played of [1, 2]) {
        await waiting.first().click();
        await expect(waiting).toHaveCount(open - played, { timeout: 30_000 });
      }
    },
  );

  // ---------------------------------------------------------------------------
  // 9. Season team page: every player's stats
  // ---------------------------------------------------------------------------

  test(
    "a tap on any player of a league team opens their season stats, and Back returns",
    { tag: "@league" },
    async ({ page }) => {
      await createAutogenSeason(page);
      await page.getByTestId("simulate-day-button").click();
      await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });
      await page.getByTitle("View team").first().click();
      const teamPage = page.getByTestId("season-team");
      await expect(teamPage).toBeVisible();
      const teamAddress = page.url();

      // The rows are close together for a mouse, and tall enough for a thumb on a touch screen.
      const mouse = await page.evaluate(() => matchMedia("(hover: hover)").matches);
      const players = teamPage.getByRole("listitem").getByRole("link");
      await expect(players.first()).toBeVisible();
      const results = teamPage.getByRole("table", { name: "Game results" }).getByRole("row");
      await expect(results).toHaveCount(2);
      for (const row of [...(await players.all()), results.last()]) {
        const { height = 0 } = (await row.boundingBox()) ?? {};
        expect(height).toBeGreaterThanOrEqual(mouse ? 24 : 43);
        if (mouse) expect(height).toBeLessThanOrEqual(32);
      }

      const playerPage = page.getByTestId("season-player");
      // The first hitter played on the first day; a team's last reliever may not have.
      await page.getByRole("list", { name: "Starting lineup" }).getByRole("link").first().click();
      const card = playerPage.getByRole("table", { name: "Batting by season" });
      await expect(card.getByRole("button", { name: /Season 1/ })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await card.getByRole("button", { name: "Career" }).click();
      await expect(playerPage.getByRole("status")).toContainText("League games: 1 game");
      await playerPage.getByRole("button", { name: "Next player" }).click();
      await page.goBack();
      await expect(page).toHaveURL(teamAddress);

      for (const list of ["Bench players", "Pitcher availability"]) {
        const link = page.getByRole("list", { name: list }).getByRole("link").last();
        await link.click();
        await expect(playerPage.getByRole("heading", { level: 1 })).toBeVisible();
        await playerPage.getByRole("button", { name: /^Back to/ }).click();
        await expect(page).toHaveURL(teamAddress);
      }
    },
  );
});
