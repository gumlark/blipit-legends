import { expect, type Page, test } from "@playwright/test";

import {
  openClassicPanel,
  openSettingsPage,
  startGameViaPlayBall,
  waitForLogLines,
} from "../utils/helpers";
import { installVoices, spokenLines } from "../utils/helpers.voices";

/** The shared Radio booth on the overhead field, without loading the TV picture. */
const start = async (page: Page, { recordings = true } = {}) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    // Setup checks recording availability even when the announcers are muted.
    if (pathname.startsWith("/broadcast/booth/") && pathname !== "/broadcast/booth/manifest.json")
      asked.push(pathname);
  });
  await installVoices(page, 60, { recordings });
  // Fast still calls live plays. Instant deliberately silences both announcers.
  await startGameViaPlayBall(page, { seed: "classicvoice1", pacing: "fast" });
  return asked;
};
const turnOn = async (page: Page) => {
  await openClassicPanel(page, "Broadcast settings");
  await openSettingsPage(page, "All volumes");
  const mixer = page.getByTestId("broadcast-settings");
  await mixer.getByRole("button", { name: "Unmute announcements and PA" }).click();
  await expect(mixer.getByRole("button", { name: "Mute commentary" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await page.getByRole("button", { name: "Close broadcast settings" }).click();
};
const voices = async (page: Page) => (await spokenLines(page)).map(({ by }) => by);

test.describe("Radio announcers on the field", { tag: "@desktop-only" }, () => {
  test.describe.configure({ timeout: 210_000 });
  test("the booth uses recordings alone and stays silent when muted", async ({ page }) => {
    const asked = await start(page);
    await waitForLogLines(page, 3);
    // The helpers start with announcements off. No speech or clip downloads yet.
    expect(asked).toEqual([]);
    expect(await voices(page)).toEqual([]);
    await turnOn(page);
    await expect
      .poll(async () => (await voices(page)).length, { timeout: 40_000 })
      .toBeGreaterThan(5);
    await openClassicPanel(page, "Broadcast settings");
    await openSettingsPage(page, "All volumes");
    const mute = page.getByRole("button", { name: "Mute commentary" });
    await mute.click();
    await expect(mute).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Close broadcast settings" }).click();
    const said = await voices(page);
    expect(said.filter((by) => by !== "recorded")).toEqual([]);
    expect(asked.length).toBeGreaterThan(0);
    // Only what was needed came, one file at a time.
    expect(asked.length).toBeLessThan(said.length + 15);
    const atMute = await page.getByTestId("play-by-play-log").locator("[data-log-index]").count();
    await waitForLogLines(page, atMute + 25, 125_000);
    expect((await voices(page)).length).toBeLessThan(said.length + 2);
  });

  test("the browser's voice calls the whole game where there are no recordings", async ({
    page,
  }) => {
    await start(page, { recordings: false });
    await turnOn(page);
    await expect
      .poll(async () => (await voices(page)).length, { timeout: 40_000 })
      .toBeGreaterThan(5);
    expect((await voices(page)).filter((by) => by !== "device")).toEqual([]);
  });
});
