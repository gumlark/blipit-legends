import { expect, type Locator, test } from "@playwright/test";

import { enter3D, openSettingsPage, startGameIn3D } from "../utils/helpers";

test(
  "caption size and motion stay accessible on Radio without loading a picture",
  {
    tag: "@desktop-only",
  },
  async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 640 });
    await enter3D(page, { watching: "radio", commentary: "radio" });
    await startGameIn3D(page, { seed: "37" });
    await expect(page.getByTestId("radio-screen")).toBeVisible();

    const open = page.getByRole("button", { name: "Broadcast settings", exact: true });
    await open.press("Enter");
    await openSettingsPage(page, "Captions and voices");
    const sheet = page.getByTestId("broadcast-settings");
    const size = sheet.getByRole("combobox", { name: "Caption size" });
    const motion = sheet.getByRole("combobox", { name: "Motion" });
    const sample = sheet.getByText("Sample call");
    const pixels = () => sample.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    const standard = await pixels();
    await size.selectOption({ label: "Larger" });
    expect(await pixels()).toBeGreaterThan(standard);
    const roomy = async (select: Locator) => {
      await select.scrollIntoViewIfNeeded();
      await expect(select).toBeInViewport({ ratio: 1 });
      expect(
        await select.evaluate((el) => el.getBoundingClientRect().height),
      ).toBeGreaterThanOrEqual(44);
    };
    await roomy(size);
    await page.getByRole("button", { name: "Back to all settings" }).press("Enter");
    const rows = sheet.getByRole("button");
    await expect(rows.filter({ hasText: "Captions and voices" })).toBeFocused();
    // There is no picture on Radio, so none to set up.
    await expect(rows.filter({ hasText: "Picture quality" })).toHaveCount(0);
    await openSettingsPage(page, "Motion");
    await motion.selectOption({ label: "Reduce" });
    await expect(motion).toHaveAccessibleDescription(/steadier cameras/);
    await roomy(motion);

    await page.getByRole("button", { name: "Close broadcast settings" }).press("Enter");
    await expect(open).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 720 });
    await open.press("Enter");
    await openSettingsPage(page, "Captions and voices");
    await expect(size).toHaveValue("larger");
    await openSettingsPage(page, "Motion");
    await expect(motion).toHaveValue("reduce");
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem("broadcastSettings") ?? "{}")),
    ).toMatchObject({
      captionSize: "larger",
      motion: "reduce",
      watching: "radio",
    });
  },
);
