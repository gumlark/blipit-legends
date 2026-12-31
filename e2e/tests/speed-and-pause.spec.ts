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
  test("a saved pace wins over the old delay, and each choice is stored", async ({ page }) => {
    await resetAppState(page);
    await page.evaluate(() => {
      localStorage.setItem("speed", "0");
      localStorage.setItem("broadcastSettings", JSON.stringify({ muted: { booth: true } }));
    });
    await startGameViaPlayBall(page, { pacing: "brisk" });
    const speed = await openBroadcastSpeed(page);
    const delay = () => page.evaluate(() => localStorage.getItem("speed"));
    await expect(speed).toHaveValue("brisk");
    await expect.poll(delay).toBe("700");
    const settings = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("broadcastSettings")!),
    );
    expect(settings).toMatchObject({ pacing: "brisk", muted: { booth: true } });
    // The same speeds as TV and Radio.
    await expect(speed.locator("option")).toHaveText(["Realistic", "Brisk", "Fast", "Instant"]);
    await expect(page.getByRole("combobox", { name: "Camera" })).toHaveCount(0);
    for (const [label, stored] of [
      ["Fast", "150"],
      ["Instant", "0"],
    ]) {
      await speed.selectOption({ label });
      await expect(speed).toHaveValue(label.toLowerCase());
      await expect.poll(delay).toBe(stored);
    }
  });

  test("Pause and speed stay above the stats on phones without WebGL", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
    });
    await startGameViaPlayBall(page);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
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
      await page.getByRole("button", { name: "Close broadcast settings" }).click();
    }
  });
});

test.describe("Pause / play button", { tag: "@desktop-only" }, () => {
  test("pausing stops the play-by-play, and resuming lets it go on", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "pause-test1", pacing: "fast" });
    const button = playbackButton(page);
    await expect(button).toHaveAttribute("aria-label", "Pause");
    await waitForLogLines(page, 5);
    await pauseGame(page);
    await expect(button).toHaveAttribute("aria-label", "Resume");

    const lines = page.getByTestId("play-by-play-log").locator("[data-log-index]");
    const paused = await lines.count();
    await page.waitForTimeout(2000);
    expect(await lines.count()).toBe(paused);

    await resumeGame(page);
    await expect(button).toHaveAttribute("aria-label", "Pause");
    await expect.poll(() => lines.count(), { timeout: 10_000 }).toBeGreaterThan(paused);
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
