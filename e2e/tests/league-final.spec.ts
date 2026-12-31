/** A whole season on the season page: fourteen days, and then the final for the title. */
import { expect, type Page, test } from "@playwright/test";

import { createAutogenSeason, playPlayoffs } from "../utils/helpers";
import { answerQuestion } from "../utils/helpers.questions";

/** One day by itself, as a player begins, and then the other thirteen with a stop in between. */
async function playRegularSeason(page: Page): Promise<void> {
  await page.getByTestId("simulate-day-button").click();
  await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });
  const playToFinal = async () => {
    await page.getByRole("button", { name: "Play to the final", exact: true }).click();
    await answerQuestion(page, "Play to the final?", "Play to the final");
  };
  await playToFinal();
  const progress = page.getByTestId("skip-ahead-progress");
  await expect(progress).toContainText(/Played [1-9]\d* of 52 games/, { timeout: 30_000 });
  await page.getByTestId("skip-ahead-stop-button").click();
  const message = page.getByText(/^Stopped after \d+ games?\.$/);
  await expect(message).toBeVisible({ timeout: 15_000 });
  const played = Number((await message.textContent())?.match(/\d+/)?.[0]);
  expect(played).toBeLessThan(52);

  // What was played is still there after a reload.
  await page.reload();
  await playToFinal();
  await expect(progress).toContainText(`of ${52 - played} games`, { timeout: 30_000 });
  await expect(page.getByTestId("final-card")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("champion-card")).toBeHidden();
  await expect(progress).toBeHidden();
}

test(
  "a season ends in a final, and the leagues page celebrates the champion and starts the next",
  { tag: ["@league", "@desktop-only"] },
  async ({ page }) => {
    test.setTimeout(240_000);
    await createAutogenSeason(page);

    await playRegularSeason(page);

    const final = page.getByTestId("final-card");
    await expect(final).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("simulate-day-button")).toBeHidden();
    await expect(final.getByText(/The first to win two games takes the title/)).toBeVisible();

    await playPlayoffs(page);
    await expect(final.getByRole("status")).toHaveText(/won it 2–[01]\./);
    await expect(final.getByTestId("final-mvp")).toBeVisible();

    await final.getByRole("link", { name: /^Game 1:/ }).click();
    await expect(page.getByText(/The final, game 1/)).toBeVisible();

    // The finished season is worth coming back to, and the next one starts from there.
    await page.goto("/leagues");
    await expect(page.getByTestId("champion-card")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("champion-banners").getByRole("link")).toHaveCount(1);

    // The app's own white must not win from the color that reads on the team's.
    const colors = await page
      .getByTestId("champion-card")
      .evaluate((card) =>
        [card, ...card.querySelectorAll("h2, p")].map((text) => getComputedStyle(text).color),
      );
    expect(new Set(colors).size).toBe(1);

    const biggestWin = page.getByTestId("best-game-biggest-win");
    await biggestWin.scrollIntoViewIfNeeded();
    const leftAt = (await biggestWin.boundingBox())!.y;
    await biggestWin.click();
    await expect(page.getByTestId("season-game")).toBeVisible();
    await page.getByRole("button", { name: "Back to leagues" }).click();
    await expect
      .poll(async () => Math.abs((await biggestWin.boundingBox())!.y - leftAt))
      .toBeLessThan(5);

    await page.getByTestId("leader-hr").click();
    await expect(page.getByTestId("season-player")).toBeVisible();
    await page.getByRole("button", { name: "Back to Leagues" }).click();

    await page.getByTestId("next-champion-banner").click();
    await expect(page.getByTestId("simulate-day-button")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Day 1 / 14")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("2");
  },
);
