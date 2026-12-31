import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import {
  createMixedManagedSeason,
  disableAnimations,
  loadFixture,
  openHeaderSettings,
  playbackButton,
  resetAppState,
  waitForNewGameDialog,
} from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");

async function audit(page: Page, screen: string) {
  await page.evaluate(AXE);
  const issues = await page.evaluate(async () => {
    await document.fonts.ready;
    const { violations } = await (window as unknown as { axe: typeof import("axe-core") }).axe.run(
      document,
      { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    );
    return violations.map(({ id, nodes }) => [
      id,
      ...nodes.map((node) => [node.html, node.failureSummary]),
    ]);
  });
  expect.soft(issues, screen).toEqual([]);
}

test(
  "Settings at 200% text without starting a game",
  { tag: "@once-per-engine" },
  async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
    const downloads: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/^\/(assets\/(broadcast|physics)\/|broadcast\/booth\/.*\.mp3$)/.test(path))
        downloads.push(path);
    });
    await resetAppState(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });
    const panel = await openHeaderSettings(page);
    const back = panel.getByRole("button", { name: "Back to Settings" });
    const fits = async () => {
      expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    };
    await expect(panel.getByRole("slider", { name: "Sound volume" })).toBeVisible();
    await expect(panel.getByRole("combobox")).toHaveCount(0);
    await fits();
    await audit(page, "Main Settings");
    const mute = panel.getByRole("button", { name: "Mute all sound" });
    await mute.press("Space");
    await expect(mute).toHaveAttribute("aria-pressed", "true");
    await mute.press("Space");
    await expect(mute).toHaveAttribute("aria-pressed", "false");
    for (const name of ["All volumes", "Captions and voices", "Picture quality", "Motion"]) {
      const row = panel.getByRole("button", { name: new RegExp(`^${name}`) });
      await page.keyboard.press("Tab");
      await expect(row).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(back).toBeFocused();
      await expect(back).toBeInViewport({ ratio: 1 });
      await fits();
      await audit(page, name);
      await back.press("Enter");
      await expect(row).toBeFocused();
      await expect(row).toBeInViewport();
    }
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(page.getByTestId(isMobile ? "header-more" : "header-settings")).toBeFocused();
    expect(downloads).toEqual([]);
  },
);

test.describe("Accessible global navigation", { tag: "@desktop-only" }, () => {
  for (const width of [320, 1280]) {
    test(`home and practice work with enlarged text and the keyboard at ${width}px`, async ({
      page,
    }) => {
      const checkFit = async (screen: string) => {
        await page.evaluate(() => {
          document.documentElement.style.fontSize = "200%";
        });
        await audit(page, screen);
        const { overflow, small } = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          small: [...document.querySelectorAll<HTMLElement>("main :is(a, button:enabled)")]
            .filter((el) => {
              const { width, height } = el.getBoundingClientRect();
              return width > 0 && Math.min(width, height) < 44;
            })
            .map((el) => el.innerText),
        }));
        expect(overflow, screen).toBeLessThanOrEqual(0);
        expect(small, screen).toEqual([]);
      };
      await page.setViewportSize({ width, height: 640 });
      await resetAppState(page);
      await expect(page.getByTestId("home-browse-leagues-button")).toBeEnabled();
      await checkFit("first visit");

      await createMixedManagedSeason(page, { name: "Intercontinental Championship League" });
      await page.goto("/");
      const next = page.getByRole("button", {
        name: /^Next game Intercontinental Championship League Day 1 of 14 .+ Up next$/,
      });
      await expect(next).toBeVisible();
      await checkFit("a league between games");
      // Nothing that the keyboard reaches is hidden behind the header.
      await page.getByTestId("home-practice-button").focus();
      await page.keyboard.press("Tab");
      await expect(next).toBeFocused();
      await expect(next).toBeInViewport({ ratio: 1 });

      await page.getByTestId("home-practice-button").press("Enter");
      await expect(page.getByRole("heading", { name: "Practice", exact: true })).toBeVisible();
      await checkFit("practice");
      await expect(
        page.getByRole("button", { name: "Pitching practice Coming soon" }),
      ).toBeDisabled();
      await page.getByTestId("practice-batting").focus();
      await page.keyboard.press("Shift+Tab");
      const home = page.getByRole("link", { name: "BlipIt Baseball Legends Home", exact: true });
      await expect(
        page.getByRole("main").getByRole("link", { name: "Home", exact: true }),
      ).toHaveCount(0);
      // Move back through the same header controls a keyboard user reaches.
      await expect(
        page.getByTestId(width === 320 ? "header-more" : "header-settings"),
      ).toBeFocused();
      for (const name of width === 320
        ? ["teams", "leagues", "home"]
        : ["help", "stats", "saves", "practice", "teams", "leagues", "home"]) {
        await page.keyboard.press("Shift+Tab");
        await expect(page.getByTestId("header-" + name)).toBeFocused();
      }
      await expect(home).toBeFocused();
      await expect(home).toHaveAttribute("href", "/");
      const box = (await home.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      await expect(home).toHaveCSS("outline-style", "solid");
      await expect(home).toBeInViewport({ ratio: 1 });
      const covered = await home.evaluate((el) => {
        const { left, top, height } = el.getBoundingClientRect();
        return !el.contains(document.elementFromPoint(left + 10, top + height / 2));
      });
      expect(covered).toBe(false);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("home-screen")).toBeVisible();
    });
  }

  test("a managed week can be declined with enlarged text on a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await resetAppState(page);
    await createMixedManagedSeason(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });

    const week = page.getByTestId("play-week-button");
    await expect(week).toBeEnabled();
    await week.press("Enter");
    const question = page.getByRole("alertdialog", { name: "Play a week?", exact: true });
    await expect(question).toHaveAccessibleDescription(/without you managing them/i);
    const cancel = question.getByRole("button", { name: "Cancel", exact: true });
    const play = question.getByRole("button", { name: "Play a week", exact: true });
    await expect(cancel).toBeFocused();
    await audit(page, "managed week");
    await expect(question).toBeInViewport({ ratio: 1 });
    for (const button of [cancel, play]) {
      await expect(button).toBeInViewport({ ratio: 1 });
      const { width, height } = (await button.boundingBox())!;
      expect(width).toBeGreaterThanOrEqual(44);
      expect(height).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Tab");
    await expect(play).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Space");
    await expect(question).toHaveCount(0);
    await expect(week).toBeFocused();
    await expect(page.getByText("Day 1 / 14", { exact: true })).toBeVisible();
    await expect(page.getByTestId("skip-ahead-progress")).toBeHidden();
  });

  for (const width of [390, 1440]) {
    test(`new player at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await resetAppState(page);
      await disableAnimations(page);
      await expect(page.getByTestId("home-browse-leagues-button")).toBeEnabled();
      await audit(page, "first home");
      if (width === 390) {
        await page.getByTestId("header-more").click();
        await audit(page, "More");
      }
      await page.getByTestId("header-settings").click();
      await audit(page, "Settings");
      await page.keyboard.press("Escape");
      await page.getByTestId("header-leagues").click();
      const start = page.getByTestId("hub-start-season");
      await expect(start).toBeVisible();
      await audit(page, "empty leagues");
      await start.click();
      const next = page.getByTestId("wizard-next-button");
      await expect(next).toBeVisible();
      await page.getByRole("radio", { name: "16 teams" }).check();
      const wizard = page.getByTestId("league-setup-wizard");
      await expect(page.getByTestId("global-header")).toBeVisible();
      for (const name of ["Format", "Teams", "Divisions", "Review"]) {
        if (name === "Teams") {
          const seed = page.getByTestId("master-seed-input");
          await expect(seed).toBeHidden();
          await audit(page, "Teams defaults");
          await wizard.getByText("Advanced", { exact: true }).press("Enter");
          await seed.fill(" ");
          await expect(next).toBeDisabled();
          await seed.fill("pennant");
        }
        if (name === "Divisions") {
          const teams = wizard.locator("button[aria-pressed]");
          await expect(teams).toHaveCount(16);
          for (const team of await teams.all()) {
            await expect(team).toBeInViewport({ ratio: 1 });
            expect((await team.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          }
          await expect(next).toBeInViewport({ ratio: 1 });
        }
        if (name === "Review") {
          const picker = wizard.getByRole("combobox", { name: "Which team will you manage?" });
          await expect(picker).toBeInViewport({ ratio: 1 });
          expect((await picker.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          await expect(wizard.getByTestId("create-season-button")).toBeDisabled();
          await picker.selectOption({ label: "Nobody, just watch" });
          await expect(wizard.getByTestId("create-season-button")).toBeEnabled();
          await wizard.getByTestId("create-season-button").focus();
        }
        await audit(page, name);
        if (name !== "Review") await next.click();
      }
      await page.keyboard.press("Escape");
      await expect(start).toBeVisible();
      await page.getByTestId("header-home").click();
      await page.getByTestId("home-load-saves-button").click();
      await expect(page.getByTestId("saves-page-empty")).toBeVisible();
      await audit(page, "empty saves");
      await page.getByTestId("header-home").click();
      await waitForNewGameDialog(page);
      await audit(page, "empty exhibition");
      await page.getByTestId("header-teams").click();
      await expect(page.getByText("No custom teams yet", { exact: true })).toBeVisible();
      await audit(page, "empty teams");
      await page.goto("/help/");
      await expect(page.getByRole("button", { name: "Search" })).toBeEnabled();
      await audit(page, "help search");
    });
  }

  const widths = [390, 1440];
  const setWidth = (page: Page, width: number) =>
    page.setViewportSize({ width, height: width === 390 ? 844 : 900 });

  test("Classic, narrow and wide", async ({ page }) => {
    await setWidth(page, widths[0]);
    await loadFixture(page, "sample-save.json");
    await playbackButton(page).click();
    for (const width of widths) {
      await setWidth(page, width);
      await audit(page, `Classic at ${width}px`);
    }
  });

  test("returning player, narrow and wide", async ({ page }) => {
    await setWidth(page, widths[0]);
    await resetAppState(page);
    await disableAnimations(page);
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
    const season = page.url();
    for (const width of widths) {
      await setWidth(page, width);
      await page.goto(season);
      const schedule = page.getByTestId("season-nav-schedule");
      await expect(schedule).toBeInViewport({ ratio: 1 });
      await audit(page, `season home at ${width}px`);
      await schedule.click();
      await expect(page.getByRole("button", { name: "Today" })).toBeVisible();
      await audit(page, `today's schedule at ${width}px`);
      await page.getByRole("button", { name: "Tomorrow" }).click();
      await expect(page.getByRole("heading", { name: "Day 2", exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Back to season" }).click();
      await page.getByTitle("View team").first().click();
      await page.getByRole("list", { name: "Starting lineup" }).getByRole("link").first().click();
      await expect(page.getByTestId("season-player")).toBeVisible();
      await audit(page, `league player card at ${width}px`);
      await page.getByTestId("header-teams").click();
      await expect(page.getByTestId("custom-team-list")).toBeVisible();
      await audit(page, `team list at ${width}px`);
      await page.getByTestId("header-home").click();
      await expect(page.getByTestId("home-continue-season-button")).toBeVisible();
      await audit(page, `returning home at ${width}px`);
      await waitForNewGameDialog(page);
      await expect(page.getByTestId("new-game-custom-away-team-select")).not.toHaveValue("");
      await audit(page, `exhibition matchup at ${width}px`);
      const away = page.getByTestId("new-game-custom-away-team-select");
      const home = page.getByTestId("new-game-custom-home-team-select");
      const a = await away.inputValue(),
        h = await home.inputValue();
      await page.locator('input[name="managed"][value="0"]').check();
      await page.getByRole("button", { name: "Swap home and away" }).click();
      await expect(away).toHaveValue(h);
      await expect(home).toHaveValue(a);
      await expect(page.locator('input[name="managed"][value="1"]')).toBeChecked();
      await audit(page, `managed exhibition at ${width}px`);
    }
  });
});
