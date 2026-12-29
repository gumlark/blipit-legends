import { expect, test } from "@playwright/test";

import { createAutogenSeason, goAhead } from "../utils/helpers";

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
    "a team of the active season can't be deleted, and the page says why",
    { tag: "@league" },
    async ({ page }) => {
      await createAutogenSeason(page);
      await page.goto("/teams");
      const teams = page.getByTestId("custom-team-list-item");
      await expect(teams).toHaveCount(8, { timeout: 15_000 });

      await teams.last().getByTestId("custom-team-delete-button").click();
      await goAhead(page);

      const reason = teams.last().getByTestId("delete-team-error");
      await expect(reason).toContainText("playing in a league right now");
      await expect(reason).toBeInViewport();
      await expect(teams).toHaveCount(8);
    },
  );

  test("a team open in two tabs can be saved in both, one after the other", async ({
    page,
    context,
  }) => {
    await page.goto("/teams");
    await page.getByTestId("custom-team-edit-button").first().click();
    await page.waitForURL(/\/edit/);
    const name = new URL(page.url());
    name.searchParams.set("part", "name");
    const other = await context.newPage();
    const field = "custom-team-name-input";
    for (const tab of [page, other]) {
      await tab.goto(name.href);
      await expect(tab.getByTestId(field)).toBeVisible({ timeout: 15_000 });
    }
    for (const [tab, newName] of [
      [page, "Herons"],
      [other, "Ospreys"],
    ] as const) {
      await tab.bringToFront();
      await tab.getByTestId(field).fill(newName);
      await tab.getByTestId("custom-team-save-button").click();
      await expect(tab.getByTestId("custom-team-list-item").getByText(newName)).toBeVisible({
        timeout: 15_000,
      });
    }
  });

  test("a new page takes over the keyboard's place when the pressed button is gone", async ({
    page,
  }) => {
    await page.goto("/teams");
    await page.getByTestId("manage-teams-back-button").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });
});
