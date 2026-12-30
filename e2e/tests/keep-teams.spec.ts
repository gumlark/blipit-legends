import { expect } from "@playwright/test";

import { createAutogenSeason, goAhead } from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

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
      await goAhead(page);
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
    await page.goto("/");
    await page.getByTestId("home-manage-teams-button").focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/teams");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    const home = page.getByRole("link", { name: "BlipIt Baseball Legends Home", exact: true });
    await home.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL((url) => url.pathname === "/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(home).toBeFocused();
  });
});
