import { expect, test } from "@playwright/test";

import {
  advanceWizardStep,
  createAutogenSeason,
  createMixedManagedSeason,
  gameScore,
  importTeamsFixture,
  openClassicPanel,
  resetAppState,
  waitForStored,
} from "../utils/helpers";
import { pageTest as it } from "../utils/helpers.pages";
import { answerQuestion } from "../utils/helpers.questions";

// ---------------------------------------------------------------------------
// P0-1: watch-mode launches must not expose manager controls
// ---------------------------------------------------------------------------

test.describe("League QA — watch-mode spectator gating", () => {
  // No beforeEach reset here — createAutogenSeason already calls resetAppState internally.

  test(
    "watch launches are spectator-only with no manager controls",
    { tag: "@league" },
    async ({ page }) => {
      await createAutogenSeason(page);

      await page.getByTestId("season-nav-schedule").click();
      await expect(page.getByTestId("season-schedule")).toBeVisible({ timeout: 15_000 });

      const watchButton = page.locator("[data-testid^='watch-game-']").first();
      await expect(watchButton).toBeVisible({ timeout: 15_000 });
      await watchButton.click();

      await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
      // Spectator sessions must never show the manager-mode toggle.
      await openClassicPanel(page, "Simulation");
      await expect(page.getByTestId("manager-mode-toggle")).not.toBeVisible();
    },
  );
});

// ---------------------------------------------------------------------------
// P0-3/P0-4: mixed-mode wizard must enforce explicit managed-team selection
// ---------------------------------------------------------------------------

test.describe("League QA — mixed-mode wizard validation", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  it(
    "mixed-mode review step requires explicit managed-team selection before create",
    { tag: "@league" },
    async ({ page }) => {
      await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
      await page.goto("/leagues/new");
      await expect(page).toHaveURL(/\/leagues\/new/, { timeout: 15_000 });

      // Wait for wizard to finish loading.
      await expect(page.getByTestId("wizard-next-button")).toBeEnabled({ timeout: 15_000 });

      // Advance to step 2 (Team Setup) — use the shared deterministic helper.
      await advanceWizardStep(page);

      // Switch to Mixed mode and pick one team.
      const mixedRadio = page.locator('input[type="radio"][name="teamMode"][value="mixed"]');
      if ((await mixedRadio.count()) > 0) {
        await mixedRadio.check();
      } else {
        await page.getByRole("radio", { name: /mixed/i }).check();
      }
      await page.locator('input[type="checkbox"]').first().check();

      await advanceWizardStep(page);

      // Review requires a managed team or an explicit choice to watch.
      await expect(page.getByTestId("managed-team-options")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("create-season-button")).toBeDisabled();
      await expect(page.getByText("Choose the team you will manage, or just watch.")).toBeVisible();
    },
  );
});

// ---------------------------------------------------------------------------
// Managing a team when every team is generated
// ---------------------------------------------------------------------------

test.describe("League QA — managing a generated team", () => {
  test("can be chosen in the setup", { tag: "@league" }, async ({ page }) => {
    await createAutogenSeason(page, { manage: true });
    await expect(page.getByTestId("managed-team")).toContainText("Your team:");
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("play-next-game-button").click();
    await expect(gameScore(page)).toBeVisible({ timeout: 30_000 });
  });

  test(
    "is not played for you by another tab",
    { tag: ["@league", "@desktop-only"] },
    async ({ page }) => {
      await createAutogenSeason(page);
      const otherTab = await page.context().newPage();
      await otherTab.goto(page.url());
      await expect(otherTab.getByTestId("simulate-day-button")).toBeVisible({ timeout: 15_000 });

      await page.getByTestId("pick-team-select").selectOption({ index: 1 });
      await page.getByTestId("pick-team-button").click();
      await expect(page.getByTestId("managed-team")).toBeVisible();

      await otherTab.getByTestId("simulate-day-button").click();
      await expect(otherTab.getByRole("alert")).toContainText("changed in another tab");
      await otherTab.reload();
      await expect(otherTab.getByTestId("managed-team")).toBeVisible({ timeout: 15_000 });
      await expect(otherTab.getByText("Day 1 / 14")).toBeVisible();
    },
  );

  test("can be chosen after a day of watching", { tag: "@league" }, async ({ page }) => {
    await createAutogenSeason(page);
    await page.getByTestId("simulate-day-button").click();
    await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 60_000 });

    await page.getByTestId("pick-team-select").selectOption({ index: 1 });
    await page.getByTestId("pick-team-button").click();
    await expect(page.getByTestId("managed-team")).toBeFocused();
    await page.getByTestId("simulate-day-button").click();
    await expect(page.getByTestId("play-next-game-button")).toBeVisible({ timeout: 60_000 });

    await page.reload();
    await expect(page.getByTestId("managed-team")).toBeVisible({ timeout: 15_000 });
  });
});

// ---------------------------------------------------------------------------
// P0-2: managed-team auto-sim action on next-game-ready branch
// ---------------------------------------------------------------------------

test.describe("League QA — managed auto-sim CTA", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test(
    "the next game is there at once, and advancing never plays it",
    { tag: "@league" },
    async ({ page }) => {
      test.setTimeout(120_000);
      await createMixedManagedSeason(page);
      const message = page.getByTestId("next-game-ready-msg");
      const matchup = page.getByTestId("next-game-matchup");
      const advance = page.getByTestId("simulate-day-button");
      await expect(message).toHaveText("Your next game is ready!");
      const first = (await matchup.getAttribute("data-game-id"))!;

      const standings = page.getByRole("table");
      const pressAdvance = async () => {
        await advance.click();
        await expect(advance).toBeEnabled({ timeout: 60_000 });
        await expect(matchup).toHaveAttribute("data-game-id", first);
      };
      await pressAdvance();
      const totals = await standings.innerText();
      await pressAdvance();
      expect(await standings.innerText()).toBe(totals);
      await expect(page.getByText("Day 1 / 14")).toBeVisible();

      // Simulated from the schedule, so the other games of the day may still be open.
      await page.getByTestId("season-nav-schedule").click();
      await page.getByTestId(`simulate-game-${first}`).click();
      await expect(page.getByTestId(`simulate-game-${first}`)).toHaveCount(0, { timeout: 60_000 });
      await page.goBack();
      await expect(matchup).not.toHaveAttribute("data-game-id", first);
      const second = (await matchup.getAttribute("data-game-id"))!;
      await advance.click();
      await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 60_000 });
      await expect(message).toHaveText("Your next game is ready!");
      await expect(matchup).toHaveAttribute("data-game-id", second);

      // Also after the page is opened again.
      await page.reload();
      await expect(matchup).toHaveAttribute("data-game-id", second);
      await expect(page.getByTestId("play-next-game-button")).toBeEnabled();
    },
  );

  test(
    "managed-team next-game-ready branch exposes auto-simulate action",
    { tag: "@league" },
    async ({ page }) => {
      await createMixedManagedSeason(page);

      await page.getByTestId("simulate-day-button").click();
      await expect(page.getByTestId("next-game-ready-msg")).toHaveText("Your next game is ready!", {
        timeout: 20_000,
      });
      await expect(page.getByTestId("auto-sim-next-game-button")).toBeVisible({ timeout: 10_000 });

      await page.getByTestId("auto-sim-next-game-button").click();
      await expect(page.getByTestId("season-home")).toBeVisible({ timeout: 20_000 });
    },
  );
});

// ---------------------------------------------------------------------------
// Playing many days in one go
// ---------------------------------------------------------------------------

test.describe("League QA — playing ahead", () => {
  test(
    "a season can be stopped partway and then played up to its final",
    { tag: "@league" },
    async ({ page }) => {
      test.setTimeout(180_000);
      await createAutogenSeason(page);
      const playToFinal = async () => {
        await page.getByTestId("play-to-end-button").click();
        await answerQuestion(page, "Play to the final?", "Play to the final");
      };

      await playToFinal();
      const progress = page.getByTestId("skip-ahead-progress");
      await expect(progress).toContainText(/Played [1-9]\d* of 56 games/, { timeout: 30_000 });
      await page.getByTestId("skip-ahead-stop-button").click();

      const message = page.getByText(/^Stopped after \d+ games?\.$/);
      await expect(message).toBeVisible({ timeout: 15_000 });
      const played = Number((await message.textContent())?.match(/\d+/)?.[0]);
      expect(played).toBeLessThan(56);

      // What was played is still there after a reload.
      await page.reload();
      await playToFinal();
      await expect(progress).toContainText(`of ${56 - played} games`, { timeout: 30_000 });

      // The final is left for the player, one game at a time.
      await expect(page.getByTestId("final-card")).toBeVisible({ timeout: 120_000 });
      await expect(page.getByTestId("champion-card")).toBeHidden();
      await expect(progress).toBeHidden();
    },
  );
});

// ---------------------------------------------------------------------------
// Abandoning the active season from the leagues page
// ---------------------------------------------------------------------------

test.describe("League QA — abandon season", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  it(
    "the leagues page can abandon the active season",
    { tag: ["@league", "@desktop-only"] },
    async ({ page }) => {
      await createMixedManagedSeason(page);
      await page.goto("/leagues");

      await page.getByTestId("abandon-season-button").click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await page.getByTestId("confirm-abandon-season").click();

      await expect(page.getByTestId("hub-start-new-season")).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("hub-view-champion")).toContainText("View season");
      await page.getByTestId("hub-start-new-season").click();
      await expect(page.getByRole("button", { name: /next →/i })).toBeVisible({ timeout: 15_000 });
    },
  );

  test(
    "two leagues run at once, and the leagues page shows both",
    { tag: "@league" },
    async ({ page }) => {
      await createMixedManagedSeason(page, { name: "Coast League" });
      await page.goto("/leagues");
      await page.getByTestId("hub-start-new-season").click();
      await page.getByTestId("wizard-next-button").click();

      // The team that plays in the first league can't be chosen for the second.
      await page.getByRole("radio", { name: "Mixed" }).check();
      const taken = page.getByRole("checkbox", { name: /Playing in Coast League/ });
      await expect(taken.first()).toBeDisabled();
      await page.getByRole("radio", { name: "All autogen" }).check();
      await advanceWizardStep(page);
      await page.getByTestId("managed-team-options").selectOption({ label: "Nobody, just watch" });
      await page.getByTestId("season-name-field").fill("Hill League");
      await page.getByTestId("create-season-button").click();
      await expect(page.getByTestId("season-home")).toBeVisible({ timeout: 20_000 });

      await page.getByTestId("simulate-day-button").click();
      await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 60_000 });

      await page.goto("/leagues");
      const cards = page.getByTestId("hub-continue-card");
      await expect(cards).toHaveCount(2);
      await expect(cards.filter({ hasText: "Hill League" })).toContainText("Day 2 / 14");
      await expect(cards.filter({ hasText: "Coast League" })).toContainText("Day 1 / 14");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);

      await page.goto("/");
      // Back returns to where the league was opened from, also after a look at its schedule.
      await page.getByRole("button", { name: /Hill League/ }).click();
      await page.getByTestId("season-nav-schedule").click();
      await page.getByRole("button", { name: "Back to season" }).click();
      await expect(page.getByTestId("season-home")).toBeVisible();
      await expect(page.getByRole("button", { name: /back to (home|leagues)/i })).toHaveCount(0);
      await page.getByRole("link", { name: "BlipIt Baseball Legends Home", exact: true }).click();

      await page.getByTestId("home-leagues-button").click();
      await page.getByRole("link", { name: "Continue Coast League" }).click();
      await expect(page.getByTestId("season-home")).toContainText("Coast League");
      await page.getByRole("button", { name: "Back to leagues" }).click();
      await expect(page.getByTestId("leagues-hub")).toBeVisible();

      // Home puts the league played last first, also when it is the older one.
      await page.getByRole("link", { name: "Continue Coast League" }).click();
      await page.getByTestId("simulate-day-button").click();
      await page.getByTestId("play-next-game-button").click();
      await expect(gameScore(page)).toBeVisible({ timeout: 20_000 });
      // The score shows a moment before the game is stored. When the own game comes first that
      // day, no other was simulated, and only the stored game tells home which league was played.
      await waitForStored(page, "engineGames", 1);
      await page.goto("/");
      await expect(page.getByTestId("home-continue-card")).toContainText("Coast League");
    },
  );

  test(
    "a season can be abandoned after it was played on in another tab",
    { tag: ["@league", "@desktop-only"] },
    async ({ page }) => {
      await createMixedManagedSeason(page);
      const otherTab = await page.context().newPage();
      await otherTab.goto("/leagues");
      await expect(otherTab.getByTestId("abandon-season-button")).toBeVisible({ timeout: 15_000 });
      await page.getByTestId("simulate-day-button").click();
      await page.getByTestId("auto-sim-next-game-button").click();
      await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });

      await otherTab.getByTestId("abandon-season-button").click();
      await otherTab.getByTestId("confirm-abandon-season").click();

      await expect(otherTab.getByTestId("hub-start-new-season")).toBeVisible({ timeout: 10_000 });
      await otherTab.reload();
      await expect(otherTab.getByTestId("hub-start-new-season")).toBeVisible({ timeout: 15_000 });
    },
  );
});
