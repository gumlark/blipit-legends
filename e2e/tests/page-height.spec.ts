import { expect } from "@playwright/test";

import { resetAppState } from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

/** On a phone the status bar can lie over the page, for instance after a game in full screen. */
test("pages reach the bottom of the window as the phone's status bar comes and goes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 839 });
  await resetAppState(page);
  await page.goto("/practice/batting");
  const header = page.getByTestId("global-header");
  await expect(header).toBeVisible();
  const statusBar = (height: number) =>
    header.evaluate((bar, px) => {
      bar.style.paddingTop = `${px}px`;
    }, height);
  const pageEnd = () =>
    page
      .locator('[data-testid="global-header"] + *')
      .evaluate((shown) => Math.round(shown.getBoundingClientRect().bottom));

  await expect.poll(pageEnd).toBe(839);
  for (const height of [65, 0]) {
    await statusBar(height);
    await expect.poll(pageEnd).toBe(839);
  }
});
