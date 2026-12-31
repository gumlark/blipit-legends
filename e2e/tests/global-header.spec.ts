import { expect } from "@playwright/test";

import { resetAppState } from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

test.describe("Global navigation", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("history and nested pages keep their current section", async ({ page }) => {
    const teams = page.getByTestId("header-teams");
    const leagues = page.getByTestId("header-leagues");
    await teams.click();
    await expect(page.getByTestId("manage-teams-screen")).toBeVisible();
    await expect(teams).toHaveAttribute("aria-current", "page");
    await leagues.click();
    await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });
    await expect(leagues).toHaveAttribute("aria-current", "page");
    await expect(teams).not.toHaveAttribute("aria-current");
    await page.goBack();
    await expect(page.getByTestId("manage-teams-screen")).toBeVisible();
    await expect(teams).toHaveAttribute("aria-current", "page");
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
    await teams.click();
    await page.getByTestId("manage-teams-create-button").click();
    await expect(page).toHaveURL(/\/teams\/new$/);
    await expect(page.getByTestId("custom-team-name-input")).toBeVisible({ timeout: 15_000 });
    await expect(teams).toHaveAttribute("aria-current", "page");
  });

  test(
    "links support a modified click without changing the current tab",
    { tag: "@desktop-only" },
    async ({ page }) => {
      const opened = page.context().waitForEvent("page");
      await page.getByTestId("header-saves").click({ modifiers: ["ControlOrMeta"] });
      const otherTab = await opened;
      await expect(otherTab.getByTestId("saves-page-empty")).toBeVisible();
      await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
      await otherTab.close();
    },
  );

  test(
    "keyboard focus, Escape and outside clicks on a narrow screen",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      const more = page.getByTestId("header-more");
      const panel = page.getByTestId("header-panel");
      await page.getByTestId("header-teams").focus();
      await page.keyboard.press("Tab");
      await expect(more).toBeFocused();
      await expect(more).toHaveAccessibleName("More pages and settings");
      await expect(more).not.toHaveCSS("outline-style", "none");
      await page.keyboard.press("Enter");
      await expect(more).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
      await expect(more).toBeFocused();
      await page.keyboard.press("Space");
      await expect(panel).toBeVisible();
      await page.mouse.click(3, 560);
      await expect(panel).toBeHidden();
      await expect(more).toHaveAttribute("aria-expanded", "false");
    },
  );

  test(
    "a thumb can open More, reach empty states and return home",
    { tag: "@mobile-only" },
    async ({ page }) => {
      const more = page.getByTestId("header-more");
      await more.tap();
      await page.getByTestId("header-saves").tap();
      await expect(page.getByTestId("saves-page-empty")).toBeVisible();
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await more.tap();
      await expect(page.getByTestId("header-saves")).toHaveAttribute("aria-current", "page");
      await page.getByTestId("header-stats").tap();
      await expect(page.getByTestId("career-stats-no-teams")).toBeVisible();
      const logo = page.getByRole("link", { name: "BlipIt Baseball Legends Home", exact: true });
      await expect(logo).toHaveAttribute("href", "/");
      await expect(page.getByRole("button", { name: /go back to home/i })).toHaveCount(0);
      await logo.tap();
      await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
      await more.tap();
      await page.getByTestId("header-help").tap();
      await expect(page).toHaveURL(/\/help\/$/);
      await page.goBack();
      await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("header-panel")).toBeHidden();
    },
  );
});

test(
  "menu and form visits with Save Data leave game downloads until play",
  { tag: "@desktop-only" },
  async ({ context, page }) => {
    const downloads: string[] = [];
    context.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (
        path.startsWith("/assets/physics/") ||
        path.startsWith("/assets/broadcast/") ||
        path.startsWith("/broadcast/ballpark/") ||
        (path.startsWith("/broadcast/characters/") && path !== "/broadcast/characters/faces.webp")
      )
        downloads.push(path);
    });

    await resetAppState(page);
    for (const [path, screen] of [
      ["/saves", "saves-page-empty"],
      ["/stats", "career-stats-no-teams"],
      ["/leagues", "leagues-hub"],
      ["/teams", "manage-teams-screen"],
    ]) {
      await page.goto(path);
      await expect(page.getByTestId(screen)).toBeVisible();
    }
    await page.getByTestId("manage-teams-create-button").click();
    await expect(page.getByTestId("uniform-home")).toBeVisible();
    await expect(page.getByTestId("uniform-model")).toHaveCount(0);
    await page.goto("/help/");
    await expect(page.getByRole("button", { name: "Search" })).toBeVisible();
    expect(downloads).toEqual([]);
  },
);
