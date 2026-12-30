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

  for (const [path, title] of [
    ["/teams", "Your teams could not be read"],
    ["/teams/ct_any/edit", "This team could not be read"],
    ["/exhibition/new", "Your teams could not be read"],
    ["/stats", "Your teams and their stats could not be read"],
    ["/leagues", "Your leagues could not be read"],
    ["/leagues/any", "This season could not be read"],
    ["/leagues/any/schedule", "This season could not be read"],
  ]) {
    test(`${path} says so, and tries again`, async ({ page }) => {
      await page.goto(path);
      const notice = page.getByTestId("could-not-read");
      await expect(notice).toContainText(title, { timeout: 30_000 });
      await expect(page.getByText(/No custom teams yet|not found|Loading/)).toHaveCount(0);

      const reloaded = page.waitForEvent("load");
      await notice.getByRole("button", { name: "Try again" }).click();
      await reloaded;
      await expect(notice).toBeVisible({ timeout: 30_000 });
    });
  }
});
