import { expect } from "@playwright/test";

import {
  expectGameOnScreen,
  loadFirstSave,
  openSavesModal,
  pitchNow,
  resetAppState,
  saveCurrentGame,
  startGameViaPlayBall,
} from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

test.describe("Save / Load", { tag: "@once-per-engine" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("a saved game opens from the window, after a reload and from home, and goes on", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "statsorder1", pacing: "fast" });
    const plays = page.getByTestId("play-lines").locator("> div");
    await expect.poll(() => plays.count(), { timeout: 60_000 }).toBeGreaterThan(1);
    // The play-by-play names each batter, and shows every pitch when asked.
    await expect(plays.last()).toContainText(
      /▲1 .*\w+ (singles|doubles|triples|hits|walks|strikes|grounds|flies|lines|pops|reaches|is)/,
    );
    const firstPlay = (await plays.last().textContent())!;
    await page.getByRole("button", { name: "Show every pitch" }).click();
    await expect(page.getByTestId("play-by-play-log")).toContainText(/strike|ball/i);
    await page.getByRole("button", { name: "Show plays only" }).click();
    const umpire = page.getByTestId("plate-umpire");
    // Folded away, so not shown.
    const name = (await umpire.textContent())!;
    expect(name).not.toBe("");

    await saveCurrentGame(page);
    const saved = await pitchNow(page);
    const modal = page.getByTestId("saves-modal");
    await expect(modal.getByTestId("saves-list-item")).toHaveCount(1);
    await page.getByTestId("saves-modal-close-button").click();
    await expect(modal).toBeHidden();
    // The same game is saved again in its own place.
    await openSavesModal(page);
    await expect(page.getByTestId("save-game-button")).toHaveText("Update save");

    await loadFirstSave(page);
    await expect(umpire).toHaveText(name);
    await expect(plays.last()).toHaveText(firstPlay);
    await expect.poll(() => pitchNow(page), { timeout: 30_000 }).toBeGreaterThan(saved);

    await page.reload();
    await expect(umpire).toHaveText(name);
    await expect(plays.last()).toHaveText(firstPlay);

    await page.goto("/saves");
    await page.getByTestId("load-save-button").click();
    await expect(page).toHaveURL("/game");
    await expectGameOnScreen(page);
    await expect(plays.last()).toHaveText(firstPlay);
  });

  test("a game that nobody saved by hand is kept, and goes on from the list", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "autosave", pacing: "fast" });
    await expect.poll(() => pitchNow(page), { timeout: 60_000 }).toBeGreaterThan(8);
    await page.goto("/saves");
    // As after closing the browser: only the database still knows the game.
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();

    const saves = page.getByTestId("saves-list-item");
    await expect(saves).toHaveCount(1);
    await expect(saves).toContainText("· Inning 1");
    await saves.getByTestId("load-save-button").click();
    await expectGameOnScreen(page);
    // The database may be a pitch or two behind what the page had noted.
    await expect.poll(() => pitchNow(page)).toBeGreaterThan(5);
  });
});
