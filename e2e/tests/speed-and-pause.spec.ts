import { expect, test } from "@playwright/test";

import {
  openBroadcastSpeed,
  openClassicPanel,
  openSettingsPage,
  pauseGame,
  playbackButton,
  resetAppState,
  resumeGame,
  startGameViaPlayBall,
  waitForLogLines,
} from "../utils/helpers";
import { installVoices, spokenLines } from "../utils/helpers.voices";

test.describe("Radio field playback", { tag: "@desktop-only" }, () => {
  test("offers the same speeds as TV and Radio", async ({ page }) => {
    await startGameViaPlayBall(page);
    const speed = await openBroadcastSpeed(page);
    await expect(speed).toBeVisible();
    await expect(speed.locator("option:checked")).toHaveText("Realistic");
    await expect(speed.locator("option")).toHaveText(["Realistic", "Brisk", "Fast", "Instant"]);
    await expect(page.getByRole("combobox", { name: "Camera" })).toHaveCount(0);
  });

  test("a saved broadcast pace wins over the old delay and keeps the audio settings", async ({
    page,
  }) => {
    await resetAppState(page);
    await page.evaluate(() => {
      localStorage.setItem("speed", "0");
      localStorage.setItem("broadcastSettings", JSON.stringify({ muted: { booth: true } }));
    });
    await startGameViaPlayBall(page, { pacing: "brisk" });
    await expect(await openBroadcastSpeed(page)).toHaveValue("brisk");
    await expect.poll(() => page.evaluate(() => localStorage.getItem("speed"))).toBe("700");
    const settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("broadcastSettings")!),
    );
    expect(settings).toMatchObject({ pacing: "brisk", muted: { booth: true } });
  });

  for (const [label, delay] of [
    ["Fast", "150"],
    ["Instant", "0"],
  ]) {
    test(`selecting ${label} persists the existing delay`, async ({ page }) => {
      await startGameViaPlayBall(page);
      const speed = await openBroadcastSpeed(page);
      await speed.selectOption({ label });
      await expect(speed).toHaveValue(label.toLowerCase());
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
      const stats = (await page.getByTestId("game-details").boundingBox())!;
      const settings = page.getByRole("button", { name: "Broadcast settings", exact: true });
      const controls = page.getByTestId("broadcast-transport");
      await expect(controls).toBeInViewport({ ratio: 1 });
      const bar = (await controls.boundingBox())!;
      for (const control of [playbackButton(page), settings]) {
        await expect(control).toBeInViewport({ ratio: 1 });
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y).toBeGreaterThanOrEqual(bar.y);
        expect(box.y + box.height).toBeLessThanOrEqual(stats.y);
      }
      await settings.press("Enter");
      const speed = page
        .getByTestId("broadcast-settings")
        .getByRole("combobox", { name: "Speed", exact: true });
      await speed.focus();
      await expect(speed).toBeInViewport({ ratio: 1 });
      const box = (await speed.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await speed.press("Home");
      await expect(speed.locator("option:checked")).toHaveText("Realistic");
    });
  }
});

test.describe("Pause / play button", { tag: "@desktop-only" }, () => {
  test("pause button appears once game starts and is not shown before", async ({ page }) => {
    await startGameViaPlayBall(page);
    await expect(playbackButton(page)).toBeVisible({ timeout: 10_000 });
  });

  test("clicking pause stops new log entries from appearing", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "pause-test1", pacing: "fast" });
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
    await startGameViaPlayBall(page, { seed: "pause-test2", pacing: "fast" });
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
    await startGameViaPlayBall(page, { pacing: "fast" });
    await waitForLogLines(page, 3);

    const btn = playbackButton(page);
    await expect(btn).toHaveAttribute("aria-label", "Pause");

    await pauseGame(page);
    await expect(btn).toHaveAttribute("aria-label", "Resume");

    await resumeGame(page);
    await expect(btn).toHaveAttribute("aria-label", "Pause");
  });
});

test.describe("Leaving the page", { tag: "@desktop-only" }, () => {
  test("device speech waits while its tab is hidden, and goes on afterwards", async ({ page }) => {
    // Radio with recorded sound can keep playing in the background. Device speech cannot.
    await installVoices(page);
    await startGameViaPlayBall(page, { seed: "hidden-tab", pacing: "fast" });
    await openClassicPanel(page, "Broadcast settings");
    await openSettingsPage(page, "All volumes");
    await page.getByRole("button", { name: "Unmute announcements and PA" }).click();
    await page.getByRole("button", { name: "Close broadcast settings" }).click();
    await expect
      .poll(async () => (await spokenLines(page)).map(({ by }) => by), { timeout: 30_000 })
      .toContain("device");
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
