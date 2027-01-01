import { expect, test } from "@playwright/test";

import { loadFixture, startGameViaPlayBall } from "../utils/helpers";

/** A new game after a finished one must not go on from its end. */
test.describe("New game after finished game — no end-of-game state replay", () => {
  test("loading a finished-game fixture then starting a new game shows fresh state", async ({
    page,
  }) => {
    // Import the finished-game fixture (gameOver=true, inning 9, score 3-5).
    await loadFixture(page, "finished-game.json");

    // The FINAL banner must be present — confirming the fixture loaded correctly.
    await expect(page.getByTestId("scoreboard").getByText("FINAL")).toBeVisible({
      timeout: 10_000,
    });

    // Navigate back to Home.
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    // Start a brand-new game from Home.
    await startGameViaPlayBall(page, { seed: "afterfinished" });

    // Positive assertion: the game is in progress, not finished.
    // FINAL only renders when gameOver=true; its absence proves the finished-game
    // state was NOT restored on top of the new session.
    const finalText = page.getByTestId("bug-final");
    const isFinalVisible = await finalText.isVisible();
    expect(isFinalVisible, "FINAL banner must not be visible after starting a new game").toBe(
      false,
    );

    // Scoreboard must reflect a fresh start: both teams' run totals in the R column are 0.
    await expect(page.getByTestId("bug-score-0")).toHaveText("0");
    await expect(page.getByTestId("bug-score-1")).toHaveText("0");
    // The R column precedes hits and errors.
    const rows = page.getByTestId("score-table").locator("tbody tr");
    const awayRunsText = (await rows.nth(0).locator("td:nth-last-child(3)").textContent())?.trim();
    const homeRunsText = (await rows.nth(1).locator("td:nth-last-child(3)").textContent())?.trim();

    expect(awayRunsText, "Away team run total should be 0 at the start of a brand-new game").toBe(
      "0",
    );
    expect(homeRunsText, "Home team run total should be 0 at the start of a brand-new game").toBe(
      "0",
    );
  });
});
