import { expect, type Page, test } from "@playwright/test";

import {
  enter3D,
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
        localStorage.setItem(
          "broadcastSettings",
          JSON.stringify({ quality: "low", studioVoices: "no" }),
        );
      });
      await startGameViaPlayBall(page, { freshView: true });
      await waitForPicture(page);
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      const canvas = await stage(page).locator(":scope > canvas").elementHandle();
      const settings = page.getByRole("button", { name: "Broadcast settings" });
      if (phone) await settings.tap();
      else await settings.click();
      const panel = page.getByTestId("broadcast-settings");
      const control = panel.getByRole("combobox", { name: "3D resolution" });
      await expect(control).toHaveValue("100");
      await expect(control).toHaveAccessibleDescription(/100%.*preset.*native resolution/);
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
      const close = page.getByRole("button", { name: "Close broadcast settings" });
      if (phone) await close.tap();
      else await close.press("Enter");
      await expect(panel).toBeHidden();
      await expect(settings).toBeFocused();
      await expect(page.getByRole("button", { name: "Resume", exact: true })).toBeVisible();
    });
  });
}

test.describe("a phone on Automatic", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("draws a lighter picture after the page died under a richer one @desktop-only", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "hardwareConcurrency", { get: () => 8 });
    });
    await enter3D(page, { quality: "auto" });
    const open = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("broadcastPictureLevel") ?? "{}").open);
    await startGameViaPlayBall(page);
    await waitForPicture(page);
    const playing = { level: "medium", stage: "playing" };
    expect(await open()).toEqual(playing);

    await page.goto("/");
    expect(await open()).toBeUndefined();

    // What a page that ran out of memory leaves behind.
    await page.evaluate((open) => {
      localStorage.setItem("broadcastPictureLevel", JSON.stringify({ open }));
    }, playing);
    await page.goBack();
    await waitForPicture(page);
    expect(await open()).toEqual({ level: "low", stage: "playing" });
  });
});
