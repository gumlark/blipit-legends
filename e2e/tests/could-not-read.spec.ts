import { expect } from "@playwright/test";

import { pageTest as test } from "../utils/helpers.pages";

/** A device whose storage can't be opened, which is what a full one can come to. */
test.describe("Saved data that can't be opened", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException("The database could not be opened", "UnknownError");
      };
    });
  });

  // The other pages show the same notice, which their own tests check.
  test("the page of the teams says so, and tries again", async ({ page }) => {
    await page.goto("/teams");
    const notice = page.getByTestId("could-not-read");
    await expect(notice).toContainText("Your teams could not be read", { timeout: 30_000 });
    await expect(page.getByText(/No custom teams yet|not found|Loading/)).toHaveCount(0);

    const reloaded = page.waitForEvent("load");
    await notice.getByRole("button", { name: "Try again" }).click();
    await reloaded;
    await expect(notice).toBeVisible({ timeout: 30_000 });
  });
});
