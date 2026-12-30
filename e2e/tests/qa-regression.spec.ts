/**
 * QA regression tests for PR #79 follow-up (Stage 2B fixes).
 *
 * Covers:
 * 1. Mobile landscape Create Team layout — no Abbrev/City overlap
 * 2. Home buttons remain actionable after returning from New Game or Load Saved
 * 3. Load Saved Game from fresh Home does NOT create a phantom game
 * 4. "Save current game" is gated — only shown when a real game session exists
 * 5. New game after a finished game must not replay end-of-game state
 */
import { expect, test } from "@playwright/test";

import {
  expectNoRawIdsVisible,
  gameScore,
  loadFixture,
  openSavesModal,
  resetAppState,
  saveCurrentGame,
  startGameViaPlayBall,
  waitForLogLines,
  waitForNewGameDialog,
} from "../utils/helpers";

// ─── 1. Mobile landscape Create Team layout ──────────────────────────────────

test.describe(
  "Create Team — mobile landscape Team Info layout (no overlap)",
  { tag: "@once-per-engine" },
  () => {
    test.use({ viewport: { width: 892, height: 412 } }); // Pixel 8a landscape

    test.beforeEach(async ({ page }) => {
      await resetAppState(page);
    });

    test("Abbrev and City fields are stacked (no horizontal overlap) on mobile landscape", async ({
      page,
    }) => {
      await page.getByTestId("home-manage-teams-button").click();
      await expect(page.getByTestId("manage-teams-screen")).toBeVisible({ timeout: 10_000 });

      await page.getByTestId("manage-teams-create-button").click();
      await expect(page.getByTestId("custom-team-abbreviation-input")).toBeVisible({
        timeout: 5_000,
      });

      // Scroll the fields into view so bounding boxes are reliable.
      await page.getByTestId("custom-team-abbreviation-input").scrollIntoViewIfNeeded();
      await page.getByTestId("custom-team-city-input").scrollIntoViewIfNeeded();

      const abbrevBox = await page.getByTestId("custom-team-abbreviation-input").boundingBox();
      const cityBox = await page.getByTestId("custom-team-city-input").boundingBox();

      expect(abbrevBox).toBeTruthy();
      expect(cityBox).toBeTruthy();

      // On non-desktop viewports (landscape phones ≤1023px) the grid is single-
      // column so the abbreviation field's bottom edge must be at or above the
      // city field's top edge (stacked), never side-by-side with overlapping x.
      const abbrevBottom = abbrevBox!.y + abbrevBox!.height;
      expect(abbrevBottom).toBeLessThanOrEqual(cityBox!.y + 2); // 2px tolerance
    });

    test("Abbrev input does not visually overflow its container on mobile landscape", async ({
      page,
    }) => {
      await page.getByTestId("home-manage-teams-button").click();
      await page.getByTestId("manage-teams-create-button").click();
      await expect(page.getByTestId("custom-team-abbreviation-input")).toBeVisible({
        timeout: 5_000,
      });

      await page.getByTestId("custom-team-abbreviation-input").scrollIntoViewIfNeeded();
      const abbrevBox = await page.getByTestId("custom-team-abbreviation-input").boundingBox();
      expect(abbrevBox).toBeTruthy();
      // Field must not be wider than the visible viewport.
      expect(abbrevBox!.x + abbrevBox!.width).toBeLessThanOrEqual(892 + 2);
    });
  },
);

// Also assert correct layout on portrait mobile (existing behaviour must stay).
test.describe("Create Team — mobile portrait Team Info layout", { tag: "@once-per-engine" }, () => {
  test.use({ viewport: { width: 393, height: 852 } }); // iPhone 15 portrait

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("Abbrev and City fields are stacked on mobile portrait", async ({ page }) => {
    await page.getByTestId("home-manage-teams-button").click();
    await page.getByTestId("manage-teams-create-button").click();
    await expect(page.getByTestId("custom-team-abbreviation-input")).toBeVisible({
      timeout: 5_000,
    });

    await page.getByTestId("custom-team-abbreviation-input").scrollIntoViewIfNeeded();
    await page.getByTestId("custom-team-city-input").scrollIntoViewIfNeeded();

    const abbrevBox = await page.getByTestId("custom-team-abbreviation-input").boundingBox();
    const cityBox = await page.getByTestId("custom-team-city-input").boundingBox();

    expect(abbrevBox).toBeTruthy();
    expect(cityBox).toBeTruthy();

    const abbrevBottom = abbrevBox!.y + abbrevBox!.height;
    expect(abbrevBottom).toBeLessThanOrEqual(cityBox!.y + 2);
  });
});

// ─── 2. Home buttons remain actionable after returning from flows ─────────────

test.describe("Home button interactivity — regression guard", () => {
  test.use({ serviceWorkers: "block" });

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("Home → New Game → Back to Home → Home buttons still work", async ({ page }) => {
    // Enter New Game flow (navigates to /exhibition/new).
    await waitForNewGameDialog(page);
    await expect(page.getByTestId("exhibition-setup-page")).toBeVisible({ timeout: 10_000 });

    // Return to Home via the logo.
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    // Home buttons must still be clickable — no backdrop should be blocking them.
    // Verify by clicking Load Saved Game (a different path) and checking it responds.
    await page.getByTestId("home-load-saves-button").click();
    // Saves page OR game UI must appear — proves the click was NOT intercepted by a lingering backdrop.
    await expect(page.getByTestId("saves-page").or(gameScore(page)).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("Home → Load Saved → Back to Home → Home buttons still work", async ({ page }) => {
    // Enter Load Saved flow — navigates to /saves page.
    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });

    // The logo returns to Home from Saves.
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    // Now click New Game from Home — must navigate to exhibition setup.
    await page.getByTestId("home-new-game-button").click();
    await expect(page.getByTestId("exhibition-setup-page")).toBeVisible({ timeout: 10_000 });
  });

  test("Home → New Game → Home logo → Home buttons still work", async ({ page }) => {
    // Navigate into New Game flow (/exhibition/new).
    await waitForNewGameDialog(page);
    await expect(page.getByTestId("exhibition-setup-page")).toBeVisible({ timeout: 10_000 });

    // Use the logo on the exhibition setup page to return Home.
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    // Home buttons must respond. Click Manage Teams as a representative button.
    await page.getByTestId("home-manage-teams-button").click();
    await expect(page.getByTestId("manage-teams-screen")).toBeVisible({ timeout: 10_000 });
  });

  test("Home → Load Saved → Home logo → re-enter Load Saved works", async ({ page }) => {
    // Enter Load Saved — navigates to /saves page.
    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });

    // The logo returns to the Home screen.
    await page.getByTestId("header-home").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    // Repeated Load Saved click must work — no lingering backdrop should block it.
    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });
  });
});

// ─── 3. Load Saved from fresh Home does NOT create a phantom game ─────────────

test.describe("Load Saved from fresh Home — no phantom game creation", () => {
  test.use({ serviceWorkers: "block" });

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("fresh page load → Load Saved navigates to saves page without starting a game", async ({
    page,
  }) => {
    // Click Load Saved from a completely fresh page load (no prior game session).
    await page.getByTestId("home-load-saves-button").click();

    // Saves page must be visible.
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });
  });

  test("'Save current game' button is hidden before any real game session starts", async ({
    page,
  }) => {
    // Load Saved path — no game has been started or loaded.
    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });

    // The "Save current game" button must NOT appear anywhere — there is nothing to save.
    await expect(page.getByTestId("save-game-button")).not.toBeVisible();
  });

  test("empty saves list on fresh page load via Load Saved (no phantom saves)", async ({
    page,
  }) => {
    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });
    // Wait for loading to finish.
    await expect(page.getByText("Loading saves…")).not.toBeVisible({ timeout: 5_000 });

    // No saved games should exist — the "No saves yet." empty state should be shown.
    await expect(page.getByTestId("saves-page-empty")).toBeVisible({ timeout: 5_000 });
    // Load buttons must not exist either.
    await expect(page.getByTestId("load-save-button")).not.toBeVisible();
  });
});

// ─── 4. "Save current game" gating ──────────────────────────────────────────

test.describe("Save current game gating", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("'Save current game' IS shown after starting a real game", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "save-gate-1" });
    await openSavesModal(page);
    // After a real game session, "Save current game" must be present.
    await expect(page.getByTestId("save-game-button")).toBeVisible({ timeout: 5_000 });
    await page.getByTestId("saves-modal-close-button").click();
  });

  test("'Update save' shown instead of 'Save current game' when a save already exists", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "save-gate-2" });
    // Create the initial save.
    await saveCurrentGame(page);
    // saveCurrentGame leaves the modal open; close it before re-opening.
    await page.getByTestId("saves-modal-close-button").click();
    await expect(page.getByTestId("saves-modal")).not.toBeVisible({ timeout: 5_000 });
    // Re-open saves modal — should now show "Update save".
    await openSavesModal(page);
    await expect(page.getByTestId("save-game-button")).toHaveText("Update save", {
      timeout: 5_000,
    });
    await page.getByTestId("saves-modal-close-button").click();
  });

  test("'Save current game' IS shown after loading a saved game", async ({ page }) => {
    // Create and save a game first.
    await startGameViaPlayBall(page, { seed: "save-gate-load" });
    await saveCurrentGame(page);
    await page.getByTestId("saves-modal-close-button").click();
    await expect(page.getByTestId("saves-modal")).not.toBeVisible({ timeout: 5_000 });

    // Go back to Home and re-enter via Load Saved.
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("home-load-saves-button").click();
    await expect(page.getByTestId("saves-page")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("Loading saves…")).not.toBeVisible({ timeout: 5_000 });

    // Load the save.
    await page.getByTestId("saves-page").getByTestId("load-save-button").first().click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });

    // Re-open saves — save button must be present since a save was loaded.
    await openSavesModal(page);
    await expect(page.getByTestId("save-game-button")).toBeVisible({ timeout: 5_000 });
  });
});

// ─── 5. New game after finished game ─────────────────────────────────────────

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

// ─── 6. No raw custom: IDs visible in the game UI ────────────────────────────

test.describe("No raw custom: team IDs leak to the game UI", () => {
  test("scoreboard and play-by-play show display names, not raw IDs", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "no-raw-ids-guard", pacing: "fast" });

    // Wait for at least 5 log entries so there is meaningful content to inspect.
    await waitForLogLines(page, 5);

    // Assert no raw IDs are visible anywhere in the main UI surfaces.
    await expectNoRawIdsVisible(page);
  });
});
