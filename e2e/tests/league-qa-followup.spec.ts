import { expect, test } from "@playwright/test";

import {
  advanceWizardStep,
  createMixedManagedSeason,
  gameScore,
  resetAppState,
  waitForStored,
} from "../utils/helpers";

test.describe("The managed team's next game", () => {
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

      // It can be simulated from here as well, and that ends the day.
      await page.getByTestId("auto-sim-next-game-button").click();
      await expect(page.getByText("Day 3 / 14")).toBeVisible({ timeout: 30_000 });
      await expect(matchup).not.toHaveAttribute("data-game-id", second);
    },
  );
});

test.describe("More than one league, or none", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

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
      await expect(otherTab.getByRole("alertdialog")).toBeVisible();
      await otherTab.getByTestId("confirm-abandon-season").click();

      await expect(otherTab.getByTestId("hub-start-new-season")).toBeVisible({ timeout: 10_000 });
      await otherTab.reload();
      await expect(otherTab.getByTestId("hub-view-champion")).toContainText("View season");
      await otherTab.getByTestId("hub-start-new-season").click();
      await expect(otherTab.getByTestId("wizard-next-button")).toBeVisible({ timeout: 15_000 });
    },
  );
});
