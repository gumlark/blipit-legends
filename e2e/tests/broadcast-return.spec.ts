import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  skipDrawing,
  SOFTWARE_3D,
  stage,
  startGameViaPlayBall,
  waitForPicture,
} from "../utils/helpers";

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
const loseGraphics = (on: Locator) =>
  on
    .locator(":scope > canvas")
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
  await loseGraphics(page.getByTestId("batting-stage"));
  await expect(ready).toHaveCount(0);
  await lookAway(page, false);
  await expect(ready).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId("practice-no-picture")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Go on" })).toBeVisible();

  // In plain view it is up to the player. A return counts for five seconds.
  await page.waitForTimeout(5500);
  await loseGraphics(page.getByTestId("batting-stage"));
  await expect(page.getByTestId("practice-no-picture")).toContainText("hits are kept");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(ready).toBeVisible({ timeout: 90_000 });
});

test("a practice that the phone closed goes on where it was", async ({ page }) => {
  // About the swings that are kept, which a blank picture counts just as well.
  await skipDrawing(page);
  await page.addInitScript(() =>
    localStorage.setItem("broadcastSettings", JSON.stringify({ quality: "low" })),
  );
  await page.goto("/practice/batting");
  await page.getByTestId("start-practice").click();
  const batting = page.getByTestId("batting-stage");
  await expect(batting).toHaveAttribute("data-ready", "true", { timeout: 90_000 });
  const swingsKept = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem("battingProgress") ?? "null")?.tally.swings ?? 0,
    );
  await expect
    .poll(
      async () => {
        await page.keyboard.press("Space");
        return swingsKept();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(0);

  await page.reload();
  const goOn = page.getByTestId("start-practice");
  await expect(goOn).toHaveText(/^Go on: contact \d+ of \d+$/);
  await expect(page.getByRole("button", { name: "Start over" })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("go-on.png") });
  const before = await swingsKept();
  await goOn.click();
  await expect(batting).toHaveAttribute("data-ready", "true", { timeout: 90_000 });
  // One more swing, and the count goes on from where it was.
  await expect
    .poll(
      async () => {
        await page.keyboard.press("Space");
        return swingsKept();
      },
      { timeout: 60_000 },
    )
    .toBeGreaterThan(before);
});

test("a 3D game stays in 3D", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "broadcastSettings",
      JSON.stringify({ quality: "low", studioVoices: "no" }),
    ),
  );
  await startGameViaPlayBall(page, { freshView: true });
  await waitForPicture(page);

  await lookAway(page, true);
  await loseGraphics(stage(page));
  await expect(stage(page)).not.toHaveAttribute("data-picture", "live");
  await lookAway(page, false);
  await waitForPicture(page);
  await expect(stage(page)).toBeVisible();
});
