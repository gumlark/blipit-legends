import { expect, test } from "@playwright/test";

import { createAutogenSeason } from "../utils/helpers";

/** Teams are there when they should be, and stay when something still needs them. */
test.describe("Keeping teams", () => {
  // Without resetAppState, which switches the starter teams off.
  test("the first launch shows the starter teams right away, with their players", async ({
    page,
  }) => {
    await page.goto("/teams");
    const teams = page.getByTestId("custom-team-list-item");
    await expect(teams.first()).toBeVisible({ timeout: 15_000 });
    const count = await teams.count();
    expect(count).toBeGreaterThan(1);
    await expect(teams.getByText(/^9 batters/)).toHaveCount(count);
  });

  test(
    "a team stays through its season, and can then be hidden and brought back",
    { tag: "@league" },
    async ({ page }) => {
      await createAutogenSeason(page);
      await page.goto("/teams");
      const teams = page.getByTestId("custom-team-list-item");
      await expect(teams).toHaveCount(8, { timeout: 15_000 });
      const last = teams.last();
      await expect(last.getByTestId("custom-team-locked")).toBeVisible();
      await expect(last.getByRole("button")).toHaveText(["Career Stats", "Edit"]);

      await page.goto("/leagues");
      await page.getByTestId("abandon-season-button").click();
      await page.getByTestId("confirm-abandon-season").click();
      await expect(page.getByTestId("hub-view-champion")).toContainText("View season");
      await page.goto("/teams");
      const hide = last.getByTestId("custom-team-hide-button");
      const name = (await hide.getAttribute("aria-label"))!.replace("Hide ", "");
      await expect(last.getByTestId("custom-team-delete-button")).toHaveCount(0);
      await hide.click();
      await expect(teams).toHaveCount(7);

      await page.reload();
      const hidden = page.getByTestId("hidden-team-list-item");
      await expect(hidden).toContainText(name);
      await expect(teams).toHaveCount(7);
      // It is still there for the season it played in.
      await hidden.getByRole("button", { name: /^Career Stats/ }).click();
      await expect(page.getByLabel("Team:").locator("option:checked")).toHaveText(name);

      await page.goto("/teams");
      await page.getByTestId("bring-team-back-button").click();
      await expect(teams).toHaveCount(8);
      await expect(page.getByTestId("hidden-teams")).toHaveCount(0);
    },
  );
});
