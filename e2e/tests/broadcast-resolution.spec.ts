import { expect, type Page, test } from "@playwright/test";

import {
  enter3D,
  openHeaderSettings,
  openSettingsPage,
  skipDrawing,
  SOFTWARE_3D,
  stage,
  startGameViaPlayBall,
  waitForPicture,
} from "../utils/helpers";

test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

/** Check a real drawing buffer on the same canvas, including when the picture is paused. */
const dimensions = (page: Page) =>
  stage(page)
    .locator(":scope > canvas")
    .evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext("webgl2")!;
      const { clientWidth, clientHeight } = canvas.parentElement!;
      return {
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        clientWidth,
        clientHeight,
      };
    });

for (const phone of [false, true]) {
  test.describe(phone ? "touch phone" : "desktop keyboard", () => {
    test.use({
      hasTouch: phone,
      deviceScaleFactor: phone ? 2 : 1,
      viewport: phone ? { width: 390, height: 844 } : { width: 1024, height: 768 },
    });

    test("3D resolution changes the paused picture in place @desktop-only", async ({ page }) => {
      await page.addInitScript(() => {
        if (!localStorage.getItem("broadcastSettings"))
          localStorage.setItem("broadcastSettings", JSON.stringify({ studioVoices: "no" }));
      });
      await page.goto("/");
      const home = await openHeaderSettings(page);
      const picture = home.getByRole("button", { name: /^Picture quality/ });
      if (phone) await picture.tap();
      else await picture.press("Enter");
      await home.getByLabel("Graphics quality").selectOption("low");
      await expect(home.getByTestId("broadcast-picture-size")).toHaveCount(0);
      await page.getByTestId("header-close").click();
      await startGameViaPlayBall(page, { freshView: true });
      await waitForPicture(page);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      const canvas = await stage(page).locator(":scope > canvas").elementHandle();
      const settings = page.getByRole("button", { name: "Broadcast settings" });
      if (phone) await settings.tap();
      else await settings.click();
      const panel = page.getByTestId("broadcast-settings");
      await openSettingsPage(page, "Picture quality");
      const control = panel.getByRole("combobox", { name: "3D resolution" });
      await expect(control).toHaveValue("100");
      await expect(control).toHaveAccessibleDescription(/runs smoother.*looks sharper/);
      await expect(panel.getByLabel("Graphics quality")).toHaveAccessibleDescription(
        /older phones/,
      );
      await control.scrollIntoViewIfNeeded();
      await expect(control).toBeInViewport();
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const verify = async (percent: number) => {
        const ratio = ((phone ? 1.5 : 1) * percent) / 100;
        await expect
          .poll(async () => {
            const { width, height, clientWidth, clientHeight } = await dimensions(page);
            return (
              width > 0 &&
              height > 0 &&
              width === Math.floor(clientWidth * ratio) &&
              height === Math.floor(clientHeight * ratio)
            );
          })
          .toBe(true);
        const { width, height, clientWidth, clientHeight } = await dimensions(page);
        const readout = panel.getByTestId("broadcast-picture-size");
        await expect(readout).toContainText(`Drawing ${width} × ${height} pixels.`);
        if (percent !== 100) {
          const base = phone ? 1.5 : 1;
          await expect(readout).toContainText(
            `100% starts at ${Math.floor(clientWidth * base)} × ${Math.floor(clientHeight * base)}`,
          );
        }
        await expect(readout).not.toContainText("Automatic lowered");
        expect(await canvas!.evaluate((node) => node.isConnected)).toBe(true);
        await expect(panel.getByLabel("Graphics quality")).toHaveValue("low");
      };
      await verify(100);
      if (phone) {
        await control.selectOption("50");
        await verify(50);
        await page.setViewportSize({ width: 844, height: 390 });
        await verify(50);
        await page.setViewportSize({ width: 320, height: 568 });
        await control.scrollIntoViewIfNeeded();
        expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      } else {
        await control.focus();
        await control.press("ArrowUp");
        await expect(control).toHaveValue("75");
        await expect(control).toBeFocused();
        await verify(75);
        await expect(control).toBeFocused();
      }
      await control.selectOption("125");
      await verify(125);
      await expect
        .poll(() =>
          page.evaluate(() => JSON.parse(localStorage.getItem("broadcastSettings")!).renderScale),
        )
        .toBe(125);
      await control.selectOption("100");
      await verify(100);
      await control.selectOption("75");
      await verify(75);
      const close = page.getByRole("button", { name: "Close broadcast settings" });
      if (phone) await close.tap();
      else await close.press("Enter");
      await expect(panel).toBeHidden();
      await expect(settings).toBeFocused();
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
      await page.goto("/");
      await openHeaderSettings(page);
      await picture.click();
      await expect(home.getByLabel("3D resolution")).toHaveValue("75");
    });
  });
}

/** Reported from an iPhone: after Ultra and 125% the page loaded again and again. */
test.describe("a phone whose page died under its picture", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("comes back lighter, then without 3D, and TV can still be chosen @desktop-only", async ({
    page,
  }) => {
    // About what the page remembers and offers, not about what the picture shows.
    await skipDrawing(page);
    /** Browsers don't say goodbye to a page they end, so the mark it left is still there. */
    const die = async () => {
      const mark = await page.evaluate(() => localStorage.getItem("broadcastPageDeaths"));
      expect(JSON.parse(mark!).open).toBeTruthy();
      await page.addInitScript((mark) => {
        if (sessionStorage.getItem("died") === mark) return;
        sessionStorage.setItem("died", mark);
        localStorage.setItem("broadcastPageDeaths", mark);
      }, mark!);
      await page.reload();
    };
    const saved = () =>
      page.evaluate(() => {
        const { quality, renderScale } = JSON.parse(localStorage.getItem("broadcastSettings")!);
        return { quality, renderScale };
      });
    await page.addInitScript(() => {
      if (sessionStorage.getItem("died")) return;
      const chosen = { quality: "medium", renderScale: 125, studioVoices: "no" };
      localStorage.setItem("broadcastSettings", JSON.stringify(chosen));
    });
    await startGameViaPlayBall(page, { freshView: true });
    await waitForPicture(page);
    await die();
    await expect(page.getByText("so its picture is lighter now")).toBeVisible({ timeout: 60_000 });
    expect(await saved()).toEqual({ quality: "auto", renderScale: 100 });
    await waitForPicture(page);
    await die();
    await expect(page.getByText("3D keeps stopping on this device")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByRole("region", { name: "Radio broadcast" })).toBeVisible();
    await page.getByRole("radio", { name: "TV (3D)" }).check();
    await waitForPicture(page);
    await expect(page.getByText("3D keeps stopping on this device")).toBeHidden();
  });
});
