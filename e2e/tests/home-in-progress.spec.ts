import { expect, test } from "@playwright/test";

import {
  createMixedManagedSeason,
  dismissUnseenPitch,
  expectGameOnScreen,
  pitchesKept,
  playbackButton,
  pressPlayBall,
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
    const games = page.getByRole("region", { name: "Pick up where you left off" });
    const current = page.getByTestId("home-resume-current-game-button");
    const card = page.getByTestId("home-continue-card");
    const leagueCards = games.getByRole("button", { name: /Harbor Summer/ });
    const addresses: string[] = [];
    for (const index of [0, 1]) {
      await page.goto(schedule);
      await page.locator('[data-testid^="watch-game-"]').nth(index).click();
      await expectGameOnScreen(page);
      await expect.poll(() => pitchesKept(page), { timeout: 30_000 }).toBeGreaterThan(0);
      addresses.push(page.url());
      await page.getByTestId("header-home").click();
      await expect(leagueCards).toHaveCount(index + 1);
      await expect(card).toContainText(/Inning \d+/);
      await expect(card.getByRole("listitem")).toHaveText([/ \d+$/, / \d+$/]);
    }
    await page.getByTestId("home-new-game-button").click();
    await page.getByTestId("seed-input").fill("league-and-exhibition");
    await pressPlayBall(page);
    await expectGameOnScreen(page);
    await expect(playbackButton(page)).toBeVisible();
    await page.getByTestId("back-to-home-button").click();
    await expect(leagueCards).toHaveCount(2);
    await expect(current).toHaveAccessibleName(/^Continue Exhibition .+ Inning \d+$/);
    await leagueCards.last().click();
    await expect(page).toHaveURL(addresses[0]);
    await expectGameOnScreen(page);
    await dismissUnseenPitch(page);
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-resume-exhibition")).toBeVisible();
    await page.getByTestId("home-resume-exhibition").click();
    await expect(page).toHaveURL(/\/game$/);
    await expectGameOnScreen(page);
  },
);
