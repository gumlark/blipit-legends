import { expect } from "@playwright/test";

import { disableAnimations, resetAppState } from "../../utils/helpers";
import { pageTest as test } from "../../utils/helpers.pages";

test.describe("Header and start screen", { tag: "@desktop-only" }, () => {
  test("one row of named touch targets at each breakpoint", async ({ page }) => {
    await resetAppState(page);
    await disableAnimations(page);
    const header = page.getByTestId("global-header");
    await expect(header).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 390, 430, 559, 560, 768, 1023, 1024, 1360, 1440]) {
      await test.step(`${width}px`, async () => {
        await page.setViewportSize({ width, height: width < 360 ? 568 : 844 });
        await expect(page.getByTestId("header-more")).toHaveCount(width < 560 ? 1 : 0);
        const home = page.getByTestId("header-home");
        const box = (await home.boundingBox())!;
        let last = box.x + box.width;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        await expect(home).toHaveAccessibleName(/Home/i);
        const actions =
          width < 560
            ? ["leagues", "teams", "more"]
            : ["leagues", "teams", "saves", "stats", "help", "settings"];
        for (const name of actions) {
          const action = page.getByTestId(`header-${name}`);
          await expect(action).toHaveAccessibleName(/\S/);
          const button = (await action.boundingBox())!;
          expect(button.x, name).toBeGreaterThanOrEqual(last - 0.5);
          expect(button.width, name).toBeGreaterThanOrEqual(44);
          expect(button.height, name).toBeGreaterThanOrEqual(44);
          expect(
            Math.abs(button.y + button.height / 2 - (box.y + box.height / 2)),
            name,
          ).toBeLessThan(2);
          last = button.x + button.width;
        }
        expect(last).toBeLessThanOrEqual(width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          width,
        );
        await expect(page.getByTestId("home-new-game-button")).toBeInViewport({ ratio: 1 });
        if ([320, 390, 768, 1024, 1440].includes(width)) {
          await expect(header).toHaveScreenshot(`header-${width}.png`);
        }
      });
    }
  });

  test("empty leagues and the setup steps fit a small phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await resetAppState(page);
    await disableAnimations(page);
    await page.getByTestId("header-leagues").click();
    const start = page.getByTestId("hub-start-season");
    await expect(start).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The footer names the version, which every release changes.
    await page
      .getByRole("contentinfo")
      .getByText(/^Version \d/)
      .evaluate((version) => {
        version.textContent = "Version 3.9.2";
      });
    await expect(page).toHaveScreenshot("leagues-320.png");
    await start.click();
    const next = page.getByTestId("wizard-next-button");
    await expect(next).toBeInViewport({ ratio: 1 });
    await expect(page).toHaveScreenshot("league-setup-320.png");
    // A draft has separate seeds for the rosters and the draw. Restore both
    // so the names and placement are stable without masking any of the clubs.
    await page.evaluate(() => {
      const key = "league_wizard_v1";
      const draft = JSON.parse(sessionStorage.getItem(key)!);
      sessionStorage.setItem(
        key,
        JSON.stringify({ ...draft, autogenSeed: "clubs", masterSeed: "pennant" }),
      );
    });
    await page.reload();
    await disableAnimations(page);
    await page.getByRole("radio", { name: "16 teams" }).check();
    await expect(page.getByRole("list", { name: /step 1 of 4/ })).toBeVisible();
    for (let i = 0; i < 3; i++) {
      await next.click();
      await expect(
        page.getByRole("heading", { name: new RegExp("New League.*" + (i + 2) + " of 4", "i") }),
      ).toBeFocused();
      if (i === 1) {
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(
          page.getByTestId("league-setup-wizard").locator("button[aria-pressed]"),
        ).toHaveCount(16);
        await expect(page).toHaveScreenshot("divisions-390.png");
        await page.setViewportSize({ width: 320, height: 568 });
      }
    }
    await expect(page.getByTestId("create-season-button")).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Format", exact: true }).click();
    await expect(page.getByRole("radio", { name: "16 teams" })).toBeChecked();
    await page.keyboard.press("Escape");
    await expect(start).toBeVisible();
  });

  test("More and its volume settings fit at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await resetAppState(page);
    await disableAnimations(page);
    await page.getByTestId("header-more").click();
    const header = page.getByTestId("global-header");
    await expect(header).toHaveScreenshot("more-320.png");
    await page.getByTestId("header-settings").click();
    const music = page.getByLabel("Menu music volume");
    const panel = page.getByTestId("header-panel");
    const close = panel.getByTestId("header-close");
    await expect(close).toBeInViewport({ ratio: 1 });
    const heading = panel.getByRole("heading", { name: "Settings" });
    await expect(heading).toBeVisible();
    expect(
      Math.abs((await heading.boundingBox())!.y - (await close.boundingBox())!.y),
    ).toBeLessThan(20);
    await expect(panel.getByRole("slider")).toHaveCount(1);
    await expect(panel.getByLabel("Sound volume")).toBeInViewport({ ratio: 1 });
    await panel.getByRole("button", { name: /^All volumes/ }).click();
    const sliders = panel.getByRole("slider");
    await expect(sliders).toHaveCount(7);
    expect(
      await sliders.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label"))),
    ).toEqual([
      "Menu music volume",
      "Stadium music volume",
      "Commentary volume",
      "Stadium announcer volume",
      "Crowd volume",
      "Field sounds volume",
      "Manager alerts volume",
    ]);
    await expect(panel.getByTestId("app-volume-bar")).toHaveCount(0);
    await expect(panel.getByLabel("Alert volume", { exact: true })).toHaveCount(0);
    await music.scrollIntoViewIfNeeded();
    await expect(music).toBeInViewport({ ratio: 1 });
    const ranges = await sliders.evaluateAll((nodes) =>
      nodes.map((n) => n.getBoundingClientRect().left),
    );
    expect(ranges).toHaveLength(7);
    expect(Math.max(...ranges) - Math.min(...ranges)).toBeLessThan(1);
    await panel.getByRole("button", { name: "Back to Settings" }).click();
    const backup = panel.getByRole("link", { name: "Back up or restore progress" });
    await backup.scrollIntoViewIfNeeded();
    await expect(backup).toBeInViewport({ ratio: 1 });
  });
});
