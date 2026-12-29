import { expect, type Page, test } from "@playwright/test";

import { SOFTWARE_3D } from "../utils/helpers";

test.use({
  launchOptions: SOFTWARE_3D,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
});
test.describe.configure({ timeout: 240_000 });

const lookAway = (page: Page, away: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, away);

/** What a phone does to pages in the background. */
const loseGraphics = (page: Page) =>
  page
    .locator("[data-testid=batting-stage] > canvas")
    .evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(),
    );

test("batting practice gets its picture back", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("broadcastSettings", JSON.stringify({ quality: "low" })),
  );
  await page.goto("/practice/batting");
  await page.getByTestId("start-practice").click();
  const ready = page.locator("[data-testid=batting-stage][data-ready=true]");
  await expect(ready).toBeVisible({ timeout: 90_000 });

  await lookAway(page, true);
  await loseGraphics(page);
  await expect(ready).toHaveCount(0);
  await lookAway(page, false);
  await expect(ready).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("practice-no-picture")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Go on" })).toBeVisible();

  // In plain view it is up to the player. A return counts for five seconds.
  await page.waitForTimeout(5500);
  await loseGraphics(page);
  await expect(page.getByTestId("practice-no-picture")).toContainText("hits are kept");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(ready).toBeVisible({ timeout: 90_000 });
});
