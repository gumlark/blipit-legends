import { expect, test } from "@playwright/test";

import {
  assertFieldAndLogVisible,
  expectGameOnScreen,
  fastForward,
  introButton,
  loadFixture,
  resetAppState,
  setFixturePacing,
  showEveryPitch,
  startGameViaPlayBall,
  waitForLogLines,
  waitForNewGameDialog,
} from "../utils/helpers";
import { pageTest } from "../utils/helpers.pages";

test.describe("Smoke", () => {
  // It watches real introductions, up to 92 seconds, and none of it depends on the screen's size.
  test(
    "autoplay begins immediately after Play Ball — no manual input required",
    { tag: "@desktop-only" },
    async ({ page }) => {
      // Realistic introductions last 52 seconds or 92 with spoken lineups. Let them
      // finish on their own before starting the usual three-entry play clock.
      const introTimeout = 110_000;
      test.setTimeout(test.info().timeout + introTimeout);
      await startGameViaPlayBall(page, { seed: "abc123" });
      await expect(introButton(page)).toBeAttached();
      await expect(introButton(page)).toHaveCount(0, { timeout: introTimeout });
      await waitForLogLines(page, 3);
    },
  );

  test(
    "autoplay runs on from the eighth inning to FINAL (freeze regression)",
    { tag: "@desktop-only" },
    async ({ page }) => {
      // Exercises the autoplay path to FINAL so CI catches any scheduler freeze regression.
      // The last innings are enough for that. Whole games play in broadcast-games.spec.ts.

      // Exercise the Director and the next-pitch scheduler on every play.
      // There are no screenshots, voice checks or human decisions in this game.
      await fastForward(page);
      await page.addInitScript(() => localStorage.setItem("_e2eNoInningPause", "1"));
      await resetAppState(page);
      await setFixturePacing(page, "fast");
      await loadFixture(page, "pr-regression-inning8-save.json", "pr-regression-teams.json");

      // Expand the play-by-play log so [data-log-index] elements are in the DOM.
      // Without this the log is collapsed and the stall watchdog below always sees
      // count=0, causing a false-positive "stalled" error even when the game runs fine.
      await waitForLogLines(page, 1, 20_000);

      // Wait for FINAL with a progress watchdog that distinguishes a slow CI runner
      // from a frozen game. If no new log lines appear for 15 s, fail immediately with
      // actionable diagnostics so the failure is easy to triage.
      let lastLogCount = 0;
      let lastLogChangeTime = Date.now();
      await expect(async () => {
        if (await page.getByTestId("bug-final").isVisible()) return;

        const currentCount = await page.locator("[data-log-index]").count();
        if (currentCount > lastLogCount) {
          lastLogCount = currentCount;
          lastLogChangeTime = Date.now();
        }
        const stalledMs = Date.now() - lastLogChangeTime;
        if (stalledMs > 15_000) {
          const scoreboardText = await page
            .getByTestId("broadcast-scorebug")
            .textContent()
            .catch(() => "?");
          throw new Error(
            `autoplay stalled: no new log lines for ${stalledMs}ms ` +
              `(log count=${currentCount}; scoreboard="${scoreboardText?.trim()}")`,
          );
        }
        throw new Error("FINAL not yet visible");
      }).toPass({ timeout: 60_000, intervals: [500] });

      await expect(page.getByTestId("bug-final")).toHaveText(/^FINAL(?:\/\d+)?$/);
      await expect(page.getByTestId("score-table")).toBeVisible();

      // Dozens of lines later the page still answers.
      expect(await page.locator("[data-log-index]").count()).toBeGreaterThan(40);
      await page.getByTestId("saves-button").click();
      await expect(page.getByTestId("saves-modal")).toBeVisible({ timeout: 5_000 });
    },
  );
});
