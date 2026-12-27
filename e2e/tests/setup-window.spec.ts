import { expect, test } from "@playwright/test";

import { resetAppState } from "../utils/helpers";

// Not tagged @league: those run in Chrome only, and it was Safari that shrank this window.
test("the season setup shows its choices, and doesn't shrink to a strip", async ({ page }) => {
  await resetAppState(page);
  await page.goto("/leagues/new?mode=allAutogen");
  await page.getByRole("radio", { name: "16 teams" }).check();
  for (let i = 0; i < 2; i++) await page.getByTestId("wizard-next-button").click();

  await expect(page.getByTestId("league-setup-wizard").locator("button[aria-pressed]")).toHaveCount(
    16,
  );
  await expect(page.getByTestId("global-header")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const wizard = await page.getByTestId("league-setup-wizard").boundingBox();
  const screen = page.viewportSize();
  expect(wizard?.height).toBeGreaterThan(Math.min(screen?.height ?? 0, 820) * 0.7);
});
