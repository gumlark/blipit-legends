import { expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { openNewTeam, resetAppState } from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");

test.describe("Team name fields", { tag: "@desktop-only" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await openNewTeam(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
  });

  test("aligns inputs under unequal labels and keeps errors below both", async ({ page }) => {
    const short = page.getByTestId("custom-team-abbreviation-input");
    const city = page.getByTestId("custom-team-city-input");
    const fields = page.locator("fieldset").filter({ has: short });
    await expect(fields).toHaveCSS("border-top-style", "none");
    await page.evaluate(AXE);
    const contrast = await fields.evaluate(async (element) => {
      const { axe } = window as unknown as { axe: typeof import("axe-core") };
      const { violations, passes } = await axe.run(element, {
        runOnly: { type: "rule", values: ["color-contrast"] },
      });
      return {
        failures: violations.flatMap(({ nodes }) => nodes.map(({ html }) => html)),
        checked: passes.some(({ id }) => id === "color-contrast"),
      };
    });
    expect(contrast).toEqual({ failures: [], checked: true });

    const aligned = async () => {
      const a = (await short.boundingBox())!;
      const b = (await city.boundingBox())!;
      expect(a.x + a.width).toBeLessThan(b.x);
      expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
      expect(a.height).toBe(b.height);
      expect(a.height).toBeGreaterThanOrEqual(44);
    };
    await aligned();
    await page.setViewportSize({ width: 1024, height: 768 });
    // Exercise wrapping independently of which fonts are installed on the runner.
    await page.addStyleTag({ content: 'label[for="ct-abbrev"] { max-width: 11ch; }' });
    const label = (await page.locator('label[for="ct-abbrev"]').boundingBox())!;
    const cityLabel = (await page.locator('label[for="ct-city"]').boundingBox())!;
    expect(label.height).toBeGreaterThan(cityLabel.height);
    await aligned();

    await page.getByTestId("custom-team-name-input").fill("Otters");
    await short.fill("A");
    await page.getByTestId("team-step-players").click();
    await page.getByTestId("custom-team-save-button").click();
    await page.getByRole("button", { name: /short name must/i }).click();
    await expect(short).toBeFocused();
    await expect(short).toHaveAttribute("aria-invalid", "true");
    await expect(short).toHaveAccessibleDescription("Use 2 or 3 letters.");
    await aligned();
    const error = (await page.locator("#ct-abbrev-error").boundingBox())!;
    const input = (await short.boundingBox())!;
    expect(error.y).toBeGreaterThanOrEqual(input.y + input.height);
    await short.fill("AB");
    await expect(short).not.toHaveAttribute("aria-invalid", "true");
    await short.press("Tab");
    await expect(city).toBeFocused();
    await aligned();
  });

  test("stacks without sideways scrolling up to the desktop breakpoint", async ({ page }) => {
    const short = page.getByTestId("custom-team-abbreviation-input");
    const city = page.getByTestId("custom-team-city-input");
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [1023, 768],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(short).toBeVisible();
      const a = (await short.boundingBox())!;
      const b = (await city.boundingBox())!;
      expect(a.y + a.height).toBeLessThan(b.y);
      for (const box of [a, b]) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const fields = page.locator("fieldset").filter({ has: short });
      expect(await fields.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
  });
});
