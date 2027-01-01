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
    // Start with the normal audio defaults and verify saved levels across reloads.
    await page.goto("/");
    const panel = await openHeaderSettings(page);
    await expect(panel.getByRole("slider")).toHaveCount(1);
    const sound = panel.getByLabel("Sound volume");
    await sound.fill("70");
    const volumes = panel.getByRole("button", { name: /^All volumes/ });
    await volumes.click();
    await expect(panel.getByRole("slider")).toHaveCount(7);
    const music = panel.getByLabel("Menu music volume");
    const muteMenu = panel.getByRole("button", { name: "Mute menu music" });
    const stadium = panel.getByLabel("Stadium music volume");
    const muteStadium = panel.getByRole("button", { name: "Mute stadium music" });
    await stadium.fill("100");
    const speech = panel.getByLabel("Commentary volume");
    const alerts = panel.getByLabel("Manager alerts volume");
    const muteAlerts = panel.getByRole("button", { name: "Mute manager alerts" });
    await alerts.fill("0.2");
    await music.fill("0.4");
    await speech.fill("65");
    await page.getByTestId("header-close").click();
    await expect(panel).toBeHidden();
    await page.reload();
    await openHeaderSettings(page);
    await expect(sound).toHaveValue("70");
    await volumes.click();
    await expect(music).toHaveValue("0.4");
    await expect(speech).toHaveValue("65");
    await expect(alerts).toHaveValue("0.2");
    await muteMenu.press("Enter");
    await expect(muteMenu).toHaveAttribute("aria-pressed", "true");
    await expect(stadium).toHaveValue("100");
    await expect(alerts).toHaveValue("0.2");
    await muteAlerts.click();
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await openHeaderSettings(page);
    await expect(sound).toHaveValue("70");
    await volumes.click();
    await expect(music).toHaveValue("0");
    await expect(stadium).toHaveValue("100");
    await muteMenu.press("Space");
    await expect(muteMenu).toHaveAttribute("aria-pressed", "false");
    await muteStadium.click();
    await expect(stadium).toHaveValue("0");
    await expect(muteStadium).toHaveAttribute("aria-pressed", "true");
    await expect(music).toHaveValue("0.4");
    await expect(alerts).toHaveValue("0");
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "true");
    await muteAlerts.click();
    await expect(muteAlerts).toHaveAttribute("aria-pressed", "false");
    await expect(alerts).toHaveValue("0.2");
    await expect(speech).toHaveValue("65");
  });

  test("entering a game and returning home keeps one set of live volume controls", async ({
    page,
  }) => {
    await resetAppState(page);
    const home = await openHeaderSettings(page);
    const volumes = home.getByRole("button", { name: /^All volumes/ });
    await volumes.click();
    const homeStadium = home.getByLabel("Stadium music volume");
    const menu = home.getByLabel("Menu music volume");
    await menu.fill("0");
    await homeStadium.fill("45");
    await page.getByTestId("header-close").click();

    await startGameViaPlayBall(page, { seed: "audiohome1" });
    const inGame = await openHeaderSettings(page);
    await expect(inGame.getByLabel("Sound volume")).toBeVisible();
    await expect(inGame.getByRole("button", { name: /^Picture quality/ })).toBeVisible();
    await volumes.click();
    await expect(inGame.getByRole("slider")).toHaveCount(7);
    await expect(menu).toHaveValue("0");
    await expect(homeStadium).toHaveValue("45");
    await homeStadium.fill("35");
    await page.getByTestId("header-close").click();

    // The game header and broadcast mixer share the same stadium level.
    await openClassicPanel(page, "Broadcast settings");
    await openSettingsPage(page, "All volumes");
    const mixer = page.getByTestId("broadcast-settings");
    const stadium = mixer.getByLabel("Stadium music volume");
    const alerts = mixer.getByLabel("Manager alerts volume");
    await expect(stadium).toHaveValue("35");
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
    await volumes.click();
    await expect(homeStadium).toHaveValue("60");
    await homeStadium.fill("75");
    await page.getByTestId("header-close").click();
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });
    const panel = await openHeaderSettings(page);
    await expect(panel.getByRole("slider")).toHaveCount(1);
    await volumes.click();
    await expect(menu).toHaveValue("0");
    await expect(homeStadium).toHaveValue("75");
    await expect(page.getByLabel("Music volume", { exact: true })).toHaveCount(0);
    await page.reload();
    await openHeaderSettings(page);
    await volumes.click();
    await expect(homeStadium).toHaveValue("75");
    await expect(menu).toHaveValue("0");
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
    await panel.getByRole("button", { name: /^All volumes/ }).click();
    const music = panel.getByLabel("Menu music volume");
    await music.fill("0.45");
    await expect(panel.getByText(/Sound is muted/)).toBeVisible();
    await expect(panel.getByRole("button", { name: "Unmute sound" })).toBeVisible();
    expect(await playing()).toBe(0);
    await panel.getByRole("button", { name: "Unmute sound" }).click();
    await expect.poll(playing).toBe(1);
    await expect(music).toHaveValue("0.45");
    await panel.getByRole("button", { name: "Mute stadium music" }).click();
    await expect(panel.getByLabel("Stadium music volume")).toHaveValue("0");
    await expect.poll(playing).toBe(1);
    const muteMenu = panel.getByRole("button", { name: "Mute menu music" });
    await muteMenu.click();
    await expect(muteMenu).toHaveAttribute("aria-pressed", "true");
    await expect.poll(playing).toBe(0);
    await muteMenu.click();
    await expect(muteMenu).toHaveAttribute("aria-pressed", "false");
    await expect.poll(playing).toBe(1);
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
