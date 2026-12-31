/** The way into a league, and the first days of a season. */
import { expect } from "@playwright/test";

import {
  advanceWizardStep,
  createAutogenSeason,
  gameScore,
  importTeamsFixture,
  openClassicPanel,
  resetAppState,
} from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";
import { answerQuestion } from "../utils/helpers.questions";

test.describe("League Mode", { tag: "@league" }, () => {
  test("the leagues page leads to the setup, and Close and Escape lead back", async ({ page }) => {
    await resetAppState(page);
    await page.goto("/leagues");
    const hub = page.getByTestId("leagues-hub");
    await expect(hub).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /back to home/i })).toHaveCount(0);
    // A new player can also build a team first.
    await expect(page.getByTestId("hub-build-first-team")).toBeVisible();
    await page.getByTestId("hub-start-autogen").click();
    await expect(page).toHaveURL(/\/leagues\/new/);
    const next = page.getByTestId("wizard-next-button");
    await expect(next).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("league-setup-wizard").getByRole("button", { name: "Close" }).click();
    await expect(hub).toBeVisible();

    await page.goto("/leagues/new");
    await expect(next).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("global-header")).toBeVisible();
    await next.press("Escape");
    await expect(page).toHaveURL(/\/leagues$/);
  });

  test("the setup asks whom to manage and about short rosters, and can fill them", async ({
    page,
  }) => {
    await resetAppState(page);
    await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
    await page.goto("/leagues/new");
    await advanceWizardStep(page);
    await page.getByRole("radio", { name: /mixed/i }).check();
    await page.locator('input[type="checkbox"]').first().check();
    await advanceWizardStep(page);

    // The season can't be made before the player says whom they manage.
    const create = page.getByTestId("create-season-button");
    await expect(create).toBeDisabled();
    await expect(page.getByText("Choose the team you will manage, or just watch.")).toBeVisible();
    await page.getByTestId("managed-team-options").selectOption({ index: 1 });
    await create.click();

    const question = page.getByRole("alertdialog", { name: "Some rosters are short" });
    await expect(question).toContainText(
      "Your team has fewer than 26 players, so its pitchers will tire quickly.",
    );
    for (const name of ["Play as is", "Choose by team", "Fill every roster"])
      await expect(question.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(create).toBeEnabled();
    await page.goto("/leagues");
    // Only a hub that has loaded, and has no league, offers this.
    await expect(page.getByTestId("hub-start-autogen")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("hub-continue-card")).toHaveCount(0);

    // The setup is still as it was left.
    await page.goto("/leagues/new");
    await expect(create).toBeEnabled({ timeout: 15_000 });
    await create.click();
    const fill = question.getByRole("button", { name: "Fill every roster" });
    await expect(fill).toBeVisible();
    // The first tap is ignored, the same as in every other question window.
    await expect(async () => {
      if (await fill.isVisible()) await fill.click({ timeout: 1_000 });
      await expect(fill).toHaveCount(0, { timeout: 300 });
    }).toPass({ timeout: 15_000 });
    await expect(page.getByTestId("season-home")).toBeVisible({ timeout: 20_000 });
    await page.goto("/teams");
    // One of the two imported teams plays in the league. The other keeps its ten players.
    const imported = page
      .getByTestId("custom-team-list-item")
      .filter({ hasText: /Visitors|Locals/ });
    await expect(imported.filter({ hasText: "13 pitchers · 4 bench" })).toHaveCount(1, {
      timeout: 15_000,
    });
  });

  // In Safari too: a worker that can't start there would go unnoticed, as the page plays instead.
  test("skipped games are played in one worker, and every player of a team has a page", async ({
    page,
  }) => {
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
  });

  test(
    "skipped games are played on the page when the worker can't be loaded",
    { tag: "@desktop-only" },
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

  test("a team can be chosen after a day of watching, and no other tab plays for it", async ({
    page,
    context,
  }) => {
    await createAutogenSeason(page);
    const season = page.url();
    // Somebody who only watches never gets the manager's controls.
    await page.getByTestId("season-nav-schedule").click();
    await page.locator("[data-testid^='watch-game-']").first().click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await openClassicPanel(page, "Simulation");
    await expect(page.getByTestId("manager-mode-toggle")).toBeHidden();

    await page.goto(season);
    await page.getByTestId("simulate-day-button").click();
    await answerQuestion(page, "Restart unfinished game?", "Restart and simulate");
    await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 60_000 });

    const otherTab = await context.newPage();
    await otherTab.goto(season);
    await expect(otherTab.getByTestId("simulate-day-button")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("pick-team-select").selectOption({ index: 1 });
    await page.getByTestId("pick-team-button").click();
    await expect(page.getByTestId("managed-team")).toBeFocused();

    await otherTab.getByTestId("simulate-day-button").click();
    await expect(otherTab.getByRole("alert")).toContainText("changed in another tab");
    await otherTab.reload();
    await expect(otherTab.getByTestId("managed-team")).toBeVisible({ timeout: 15_000 });
    await expect(otherTab.getByText("Day 2 / 14")).toBeVisible();
    await expect(otherTab.getByTestId("play-next-game-button")).toBeVisible();
  });
});
