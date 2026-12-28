import { expect, test } from "@playwright/test";

import {
  createMixedManagedSeason,
  dismissUnseenPitch,
  pitchesKept,
  playbackButton,
  resetAppState,
  setFixturePacing,
} from "../utils/helpers";

test(
  "home distinguishes two paused league games and an exhibition",
  { tag: ["@league", "@desktop-only"] },
  async ({ page }) => {
    await resetAppState(page);
    // A realistic introduction outlasts the wait for the first kept pitch.
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
    const schedule = `${page.url()}/schedule`;
    const games = page.getByRole("region", { name: "Games in progress" });
    const current = page.getByTestId("home-resume-current-game-button");
    const leagueCards = games.getByRole("button").filter({ hasText: "Harbor Summer" });
    const addresses: string[] = [];
    for (const index of [0, 1]) {
      await page.goto(schedule);
      await page.locator('[data-testid^="watch-game-"]').nth(index).click();
      await expect(page.getByTestId("broadcast-scorebug")).toBeVisible({ timeout: 20_000 });
      await expect.poll(() => pitchesKept(page), { timeout: 30_000 }).toBeGreaterThan(0);
      addresses.push(page.url());
      await page.getByTestId("header-home").click();
      await expect(leagueCards).toHaveCount(index + 1);
      await expect(current).toContainText(/\d+–\d+ · Inning \d+/);
    }
    await page.getByTestId("home-new-game-button").click();
    await expect(page.getByTestId("new-game-custom-away-team-select")).not.toHaveValue("");
    await page.getByTestId("seed-input").fill("league-and-exhibition");
    await page.getByTestId("play-ball-button").click();
    await expect(page.getByTestId("broadcast-scorebug")).toBeVisible({ timeout: 20_000 });
    await expect(playbackButton(page)).toBeVisible();
    await page.getByTestId("back-to-home-button").click();
    await expect(leagueCards).toHaveCount(2);
    await expect(current).toContainText("Exhibition");
    await expect(current).toContainText("Resume Current Game");
    await leagueCards.last().click();
    await expect(page).toHaveURL(addresses[0]);
    await expect(page.getByTestId("broadcast-scorebug")).toBeVisible();
    await dismissUnseenPitch(page);
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-resume-exhibition")).toBeVisible();
    await page.getByTestId("home-resume-exhibition").click();
    await expect(page).toHaveURL(/\/game$/);
    await expect(page.getByTestId("broadcast-scorebug")).toBeVisible();
  },
);
