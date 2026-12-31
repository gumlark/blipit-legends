import { expect, test } from "@playwright/test";

import {
  dismissUnseenPitch,
  gameScore,
  goAhead,
  importTeamsFixture,
  openSavesModal,
  resetAppState,
  saveCurrentGame,
  seedSaveFixture,
  startGameViaPlayBall,
  waitForLogLines,
  waitForNewGameDialog,
} from "../utils/helpers";
import { answerQuestion } from "../utils/helpers.questions";
import { loadSaveByName, pitchNow } from "../utils/helpers.saves";

/**
 * Modal / dialog smoke tests — verify open/close behavior, form state,
 * and one representative destructive action for each key dialog in the app.
 *
 * They run on desktop Chrome and on a phone in Safari, where a button is the hardest to reach.
 */
test.describe("Modals", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test.describe("Saves modal", () => {
    test("replacing the oldest save needs a separate answer inside Saves", async ({ page }) => {
      await startGameViaPlayBall(page, { seed: "replace", pacing: "realistic" });
      await openSavesModal(page);
      const modal = page.getByTestId("saves-modal");
      const rows = modal.getByTestId("saves-list-item");
      await expect(rows).toHaveCount(1);

      // An older installation could import saves past the limit. Keep their dates distinct
      // and recent so that startup will leave the snapshots alone.
      const now = await page.evaluate(() => Date.now());
      const archive = (age: number) =>
        seedSaveFixture(page, "sample-save.json", ({ header }) => {
          header["name"] = `Archive ${age}`;
          header["updatedAt"] = now - age * 1000;
        });
      const oldest = await archive(3);
      const newer = await archive(2);
      const newest = await archive(1);
      await page.reload();
      await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
      await dismissUnseenPitch(page);
      await openSavesModal(page);
      await expect(rows).toHaveCount(4);

      // Remove the live game's own save. Saving again now needs one of the three slots.
      const current = rows.filter({ hasNotText: "Archive" });
      await current.getByTestId("delete-save-button").click();
      await answerQuestion(page, "Delete this save?", "Delete");
      await expect(current).toHaveCount(0);
      await expect(rows).toHaveCount(3);

      const save = modal.getByTestId("save-game-button");
      await save.press("Enter");
      const question = page.getByRole("alertdialog", { name: "Replace oldest save?" });
      await expect(question).toHaveAccessibleDescription(/Only 3 saves are kept/);
      await expect(question).toContainText(oldest);
      await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(modal).toBeVisible();
      await expect(save).toBeFocused();
      await expect(rows).toHaveCount(3);
      await expect(rows.filter({ hasText: oldest })).toHaveCount(1);

      await save.press("Enter");
      await answerQuestion(page, "Replace oldest save?", "Replace save");
      await expect(current).toHaveCount(1);
      await expect(rows.filter({ hasText: oldest })).toHaveCount(0);
      await expect(rows.filter({ hasText: newer })).toHaveCount(1);
      await expect(rows.filter({ hasText: newest })).toHaveCount(1);
      await expect(rows).toHaveCount(3);
    });
  });

  // ── Regression: load-from-modal autoplay + save ───────────────────────────
  //
  // These tests guard the two bugs fixed in this PR:
  //   1. The autoplay tick-chain died when a save was loaded via the in-game modal
  //      while the previous game was already finished (stale gameStateRef guard).
  //   2. Clicking "Save current game" after a modal load threw a DataCloneError
  //      because `dispatch` leaked into the stored state snapshot.

  test.describe("Modal load regression", () => {
    // This test uses the exact save + teams that the user reported in the PR comment
    // (Boston Pioneers vs Portland Dynamo, Inning 8). Both teams must be present
    // in local storage before loading the save.
    test("exact user-reported save loads and autoplay resumes (regression: inning-8 custom teams)", async ({
      page,
    }) => {
      // Seed the custom teams and save into local persistence before starting any game.
      await resetAppState(page);
      await importTeamsFixture(page, "pr-regression-teams.json");
      await seedSaveFixture(page, "pr-regression-inning8-save.json", ({ header }) => {
        header["name"] = "E2E inning eight fixture";
      });

      // Start a game with fixture teams so the scheduler is running.
      await startGameViaPlayBall(page, { seed: "regr-pr-save", pacing: "fast" });
      await waitForLogLines(page, 5);

      // Load the exact user-reported inning-8 save via the in-game modal.
      await openSavesModal(page);
      await loadSaveByName(page, "E2E inning eight fixture");

      // Closing the window starts the conversion. Then this game takes the other one's place, and
      // goes on by itself.
      await expect(page.getByTestId("play-by-play-log")).toContainText(
        "Loaded: E2E inning eight fixture",
      );
      const loaded = await pitchNow(page);
      await expect.poll(() => pitchNow(page), { timeout: 30_000 }).toBeGreaterThan(loaded);

      // Saving must also succeed without DataCloneError.
      await openSavesModal(page);
      await page.getByTestId("save-game-button").click();
      await expect(page.getByTestId("play-by-play-log")).toContainText("Game saved!", {
        timeout: 10_000,
      });
      await expect(page.getByTestId("play-by-play-log")).not.toContainText("Failed to save game");
    });
  });
});
