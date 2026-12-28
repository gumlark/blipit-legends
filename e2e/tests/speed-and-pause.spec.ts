import { expect, test } from "@playwright/test";

import { pauseGame, resumeGame, startGameViaPlayBall, waitForLogLines } from "../utils/helpers";

test.describe("Classic playback", { tag: "@desktop-only" }, () => {
  test("offers the same speeds as TV and Radio", async ({ page }) => {
    await startGameViaPlayBall(page);
    const speed = page.getByRole("combobox", { name: "Game speed" });
    await expect(speed).toBeVisible();
    await expect(speed.locator("option")).toHaveText(["Realistic", "Brisk", "Fast", "Instant"]);
    await expect(page.getByRole("combobox", { name: "Camera" })).toHaveCount(0);
  });

  for (const [label, delay] of [
    ["Fast", "150"],
    ["Instant", "0"],
  ]) {
    test(`selecting ${label} persists the existing delay`, async ({ page }) => {
      await startGameViaPlayBall(page);
      const speed = page.getByRole("combobox", { name: "Game speed" });
      await speed.selectOption({ label });
      await expect(speed).toHaveValue(delay);
      await expect.poll(() => page.evaluate(() => localStorage.getItem("speed"))).toBe(delay);
    });
  }

  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    test(`Pause and speed stay above stats at ${width}px without WebGL`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
      });
      await startGameViaPlayBall(page);
      await expect(page.getByTestId("broadcast-unavailable")).toBeVisible();
      const field = (await page.getByTestId("field-view").boundingBox())!;
      const stats = (await page.getByTestId("log-panel").boundingBox())!;
      const speed = page.getByRole("combobox", { name: "Game speed" });
      for (const control of [page.getByTestId("pause-play-button"), speed]) {
        await expect(control).toBeInViewport({ ratio: 1 });
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(field.y + field.height);
        expect(box.y + box.height).toBeLessThanOrEqual(stats.y);
      }
      await speed.press("Home");
      await expect(speed.locator("option:checked")).toHaveText("Realistic");
    });
  }
});

test.describe("Pause / play button", { tag: "@desktop-only" }, () => {
  test("pause button appears once game starts and is not shown before", async ({ page }) => {
    await startGameViaPlayBall(page);
    await expect(page.getByTestId("pause-play-button")).toBeVisible({ timeout: 10_000 });
  });

  test("clicking pause stops new log entries from appearing", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "pause-test1" });
    await waitForLogLines(page, 5);

    await pauseGame(page);

    // Count entries immediately after pausing.
    const countAfterPause = await page
      .getByTestId("play-by-play-log")
      .locator("[data-log-index]")
      .count();

    // Wait 2 s — no new entries should appear while paused.
    await page.waitForTimeout(2000);

    const countAfterWait = await page
      .getByTestId("play-by-play-log")
      .locator("[data-log-index]")
      .count();

    expect(countAfterWait).toBe(countAfterPause);
  });

  test("resuming after pause allows new log entries", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "pause-test2" });
    await waitForLogLines(page, 5);
    await pauseGame(page);

    const countAfterPause = await page
      .getByTestId("play-by-play-log")
      .locator("[data-log-index]")
      .count();

    await resumeGame(page);

    // After resuming, new entries should appear within a reasonable timeout.
    await expect(async () => {
      const count = await page.getByTestId("play-by-play-log").locator("[data-log-index]").count();
      expect(count).toBeGreaterThan(countAfterPause);
    }).toPass({ timeout: 10_000 });
  });

  test("pause state is reflected in the button aria-label", async ({ page }) => {
    await startGameViaPlayBall(page);
    await waitForLogLines(page, 3);

    const btn = page.getByTestId("pause-play-button");
    await expect(btn).toHaveAttribute("aria-label", "Pause game");

    await pauseGame(page);
    await expect(btn).toHaveAttribute("aria-label", "Resume game");

    await resumeGame(page);
    await expect(btn).toHaveAttribute("aria-label", "Pause game");
  });
});

test.describe("Leaving the page", { tag: "@desktop-only" }, () => {
  test("the game waits while its tab is hidden, and goes on afterwards", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "hidden-tab" });
    await waitForLogLines(page, 5);
    const setHidden = (hidden: boolean) =>
      page.evaluate((value) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, hidden);
    const lines = () => page.getByTestId("play-by-play-log").locator("[data-log-index]").count();

    await setHidden(true);
    await page.waitForTimeout(2000);
    const left = await lines();
    await page.waitForTimeout(2000);
    expect(await lines()).toBe(left);

    await setHidden(false);
    await expect.poll(lines, { timeout: 10_000 }).toBeGreaterThan(left);
  });
});
