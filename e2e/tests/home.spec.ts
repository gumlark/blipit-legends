import { expect } from "@playwright/test";

import {
  gameScore,
  goAhead,
  resetAppState,
  saveCurrentGame,
  startGameViaPlayBall,
} from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

test.describe("Home Screen", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  // Reported on 2026-12-22: after a reload only "Load Saved Game" led back to the game.
  test("Resume Current Game is still there after a reload, until the save is deleted", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "home-resume-reload" });
    await saveCurrentGame(page);
    await page.keyboard.press("Escape");
    await page.getByTestId("back-to-home-button").click();
    const resume = page.getByTestId("home-resume-current-game-button");
    await expect(resume).toBeVisible({ timeout: 10_000 });

    await page.reload();
    await expect(resume).toBeVisible({ timeout: 15_000 });
    await resume.click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("back-to-home-button").click();
    await expect(resume).toBeVisible({ timeout: 10_000 });
    await page.reload();
    await page.getByTestId("home-load-saves-button").click();
    const deletes = page.getByRole("button", { name: /delete save/i });
    await expect(deletes.first()).toBeVisible({ timeout: 15_000 });
    for (let left = await deletes.count(); left > 0; left--) {
      await deletes.first().click();
      await goAhead(page);
      await expect(deletes).toHaveCount(left - 1);
    }
    await page.reload();
    await page.goto("/");
    await expect(page.getByTestId("home-new-game-button")).toBeVisible({ timeout: 15_000 });
    await expect(resume).toHaveCount(0);
  });
});

test.describe("Studio link", () => {
  test("has room for a finger, and is clear of its neighbors", async ({ page }) => {
    await page.goto("/");
    const link = page.getByTestId("home-studio-link");
    await expect(link).toBeVisible({ timeout: 15_000 });

    for (const [width, height] of [
      [320, 568],
      [393, 659],
      [430, 739],
      [667, 375],
      [915, 412],
    ]) {
      await page.setViewportSize({ width, height });
      const measured = await link.evaluate((studioLink) => {
        const home = document.querySelector('[data-testid="home-screen"]')!;
        home.scrollTo(0, home.scrollHeight);
        window.scrollTo(0, document.documentElement.scrollHeight);

        const text = studioLink.getBoundingClientRect();
        const area = getComputedStyle(studioLink, "::before");
        const top = text.top + (Number.parseFloat(area.top) || 0);
        const bottom = text.bottom - (Number.parseFloat(area.bottom) || 0);
        const center = text.left + text.width / 2;
        const report = document
          .querySelector('[data-testid="home-report-link"]')!
          .getBoundingClientRect();
        return {
          tall: bottom - top,
          tapsLand: [top + 1, bottom - 1].every(
            (y) => document.elementFromPoint(center, y) === studioLink,
          ),
          bottom,
          separate:
            report.right <= text.left ||
            text.right <= report.left ||
            report.bottom <= top ||
            bottom <= report.top,
          spaceBelow: innerHeight - bottom,
        };
      });
      const size = `${width}x${height}`;
      expect(measured.tall, size).toBeGreaterThanOrEqual(43.5);
      expect(measured.tapsLand, size).toBe(true);
      expect(measured.separate, size).toBe(true);
      expect(measured.spaceBelow, size).toBeGreaterThan(0);
    }
  });
});

test("Install explains itself and never covers the title @once-per-engine", async ({ page }) => {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const install = page.getByRole("button", { name: "Install BlipIt" });
    for (const size of ["100%", "200%"]) {
      await page.evaluate((fontSize) => {
        document.documentElement.style.fontSize = fontSize;
      }, size);
      await install.click({ trial: true });
      const button = (await install.boundingBox())!;
      // The heading is as wide as the picture, its words are not.
      const words = page.getByRole("heading", { level: 1 }).locator("> *").first();
      const title = (await words.boundingBox())!;
      const isApart =
        title.y >= button.y + button.height ||
        button.y >= title.y + title.height ||
        title.x + title.width <= button.x;
      expect(isApart, `${width}×${height} at ${size} text`).toBe(true);
    }
  }
  await page.getByRole("button", { name: "Install BlipIt" }).click();
  await expect(page.getByRole("dialog", { name: "Install BlipIt" })).toBeVisible();
});
