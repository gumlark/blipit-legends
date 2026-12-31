import { expect } from "@playwright/test";

import { createMixedManagedSeason, resetAppState, startMixedLeague } from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

test.describe("Some rosters are short", { tag: "@league" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("asks before the league is made, and closing it goes back to the setup", async ({
    page,
  }) => {
    await startMixedLeague(page);
    const question = page.getByRole("alertdialog", { name: "Some rosters are short" });
    await expect(question).toContainText(
      "Your team has fewer than 26 players, so its pitchers will tire quickly.",
    );
    for (const name of ["Play as is", "Choose by team", "Fill every roster"])
      await expect(question.getByRole("button", { name })).toBeInViewport({ ratio: 1 });

    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(page.getByTestId("create-season-button")).toBeEnabled();
    await page.goto("/leagues");
    // Only a hub that has loaded, and has no league, offers this.
    await expect(page.getByTestId("hub-start-autogen")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("hub-continue-card")).toHaveCount(0);
  });

  test(
    "fills the team for the league, and for good",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await createMixedManagedSeason(page, { rosters: "Fill every roster" });
      await page.goto("/teams");
      // One of the two imported teams plays in the league. The other keeps its ten players.
      const imported = page
        .getByTestId("custom-team-list-item")
        .filter({ hasText: /Visitors|Locals/ });
      await expect(imported.filter({ hasText: "13 pitchers · 4 bench" })).toHaveCount(1, {
        timeout: 15_000,
      });
    },
  );
});
