/**
 * The home screen's music and the volume settings, in a real browser. Playwright's Chromium lets
 * music start without a tap, so the wait for one is only checked in unit tests.
 */
import { expect, test } from "@playwright/test";

import {
  openClassicPanel,
  openHeaderSettings,
  openSettingsPage,
  resetAppState,
  startGameViaPlayBall,
} from "../utils/helpers";

test.describe("Sound settings", () => {
  test("settings on home control all channels and survive a reload", async ({ page }) => {
    // resetAppState mutes announcements on every navigation. All three levels must persist.
    await page.goto("/");
    const panel = await openHeaderSettings(page);
    await expect(panel.getByRole("slider")).toHaveCount(1);
    const sound = panel.getByLabel("Sound volume");
    await sound.fill("70");
    const volumes = panel.getByRole("button", { name: /^All volumes/ });
    await volumes.click();
    await expect(panel.getByRole("slider")).toHaveCount(8);
    const music = panel.getByLabel("Music volume", { exact: true });
    const speech = panel.getByLabel("Announcement volume");
    const alerts = panel.getByLabel("Manager alerts volume");
    const muteAlerts = panel.getByRole("button", { name: "Mute manager alerts" });
    await alerts.fill("0.2");
    await music.fill("0.4");
    await speech.fill("0.65");
    await page.getByTestId("header-close").click();
    await expect(panel).toBeHidden();
    await page.reload();
    await openHeaderSettings(page);
    await expect(sound).toHaveValue("70");
    await volumes.click();
    await expect(music).toHaveValue("0.4");
    await expect(speech).toHaveValue("0.65");
    await expect(alerts).toHaveValue("0.2");
    await panel.getByRole("button", { name: "Mute music" }).press("Enter");
    await expect(alerts).toHaveValue("0.2");
    await muteAlerts.click();
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await openHeaderSettings(page);
    await expect(sound).toHaveValue("70");
    await volumes.click();
    await expect(music).toHaveValue("0");
    await panel.getByRole("button", { name: "Unmute music" }).press("Space");
    await expect(music).toHaveValue("0.4");
    await expect(alerts).toHaveValue("0");
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "true");
    await muteAlerts.click();
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "false");
    await expect(alerts).toHaveValue("0.2");
    await expect(speech).toHaveValue("0.65");
  });

  test("entering a game and returning home keeps one set of live volume controls", async ({
    page,
  }) => {
    await resetAppState(page);
    const home = await openHeaderSettings(page);
    const volumes = home.getByRole("button", { name: /^All volumes/ });
    await volumes.click();
    const homeStadium = home.getByLabel("Stadium music volume");
    await homeStadium.fill("45");
    await page.getByTestId("header-close").click();

    await startGameViaPlayBall(page, { seed: "audiohome1" });
    const inGame = await openHeaderSettings(page);
    const master = inGame.getByLabel("Music volume", { exact: true });
    await expect(page.getByLabel("Music volume", { exact: true })).toHaveCount(1);
    await master.fill("0.35");
    await page.getByTestId("header-close").click();

    // The broadcast has a separate stadium mix. Neither its mute nor manager alerts
    // should change the saved master level.
    await openClassicPanel(page, "Broadcast settings");
    await openSettingsPage(page, "All volumes");
    const mixer = page.getByTestId("broadcast-settings");
    const stadium = mixer.getByLabel("Stadium music volume");
    const alerts = mixer.getByLabel("Manager alerts volume");
    await expect(stadium).toHaveValue("45");
    await stadium.fill("60");
    await alerts.fill("0.35");
    const mute = mixer.getByRole("button", { name: "Mute stadium music" });
    const alertsMute = mixer.getByRole("button", { name: "Mute manager alerts" });
    await mute.press("Enter");
    await expect(mute).toHaveAttribute("aria-pressed", "true");
    await expect(stadium).toHaveValue("0");
    await expect(alerts).toHaveValue("0.35");
    await alertsMute.click();
    await expect(alerts).toHaveValue("0");
    await mute.press("Space");
    await expect(stadium).toHaveValue("60");
    await expect(alertsMute).toHaveAttribute("aria-pressed", "true");
    await alertsMute.click();
    await expect(alerts).toHaveValue("0.35");
    await page.getByRole("button", { name: "Close broadcast settings" }).click();

    await openHeaderSettings(page);
    await expect(master).toHaveValue("0.35");
    await master.fill("0.6");
    await page.getByTestId("header-close").click();
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });
    const panel = await openHeaderSettings(page);
    await expect(panel.getByRole("slider")).toHaveCount(1);
    await volumes.click();
    await expect(master).toHaveValue("0.6");
    await expect(page.getByLabel("Music volume", { exact: true })).toHaveCount(1);
    await page.reload();
    await openHeaderSettings(page);
    await volumes.click();
    await expect(homeStadium).toHaveValue("60");
    await expect(home.getByLabel("Manager alerts volume")).toHaveValue("0.35");
  });
});

test.describe("Home screen music", { tag: "@desktop-only" }, () => {
  test("the recorded main theme plays, again after muting, and without a network", async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const themes: BaseAudioContext[] = [];
      Object.assign(window, { themes });
      const playing: number[] = [];
      (window as Window & { __themeLengths?: number[] }).__themeLengths = playing;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if ((this.buffer?.duration ?? 0) > 60) themes.push(this.context);
        playing.push(this.buffer?.duration ?? 0);
        return start.apply(this, args);
      };
    });
    const expectTheme = async () => {
      // Browsers that hold music back let it play after the first press.
      await page.getByTestId("home-screen").click({ position: { x: 5, y: 5 } });
      await expect
        .poll(
          () =>
            page.evaluate(
              () => (window as Window & { __themeLengths?: number[] }).__themeLengths?.[0] ?? 0,
            ),
          { timeout: 15_000 },
        )
        .toBeGreaterThan(60);
    };

    await resetAppState(page);
    await expectTheme();

    const playing = () =>
      page.evaluate(
        () =>
          (window as Window & { themes?: BaseAudioContext[] }).themes?.filter(
            (ctx) => ctx.state === "running",
          ).length,
      );
    const panel = await openHeaderSettings(page);
    const mute = panel.getByRole("button", { name: "Mute all sound" });
    await expect.poll(playing).toBe(1);
    await mute.click();
    await expect.poll(playing).toBe(0);
    await mute.click();
    await expect.poll(playing).toBe(1);
    await panel.getByRole("button", { name: /^All volumes/ }).click();
    await panel.getByRole("button", { name: "Mute music" }).click();
    await panel.getByRole("button", { name: "Unmute music" }).click();
    await expect(panel.getByRole("button", { name: "Mute music" })).toBeVisible();
    expect(errors).toEqual([]);
    await page.getByTestId("header-close").click();

    // The second visit goes through the service worker, which keeps the recording.
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expectTheme();
    await context.setOffline(true);
    await page.reload();
    await expectTheme();
  });
});
