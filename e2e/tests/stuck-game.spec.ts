import { expect, type Page, test } from "@playwright/test";

import {
  dismissUnseenPitch,
  expectGameOnScreen,
  resetAppState,
  skipDrawing,
  startGameViaPlayBall,
} from "../utils/helpers";
import { pageTest } from "../utils/helpers.pages";

// Let the game mount before polling for the names loaded from the team database.
const openLineScore = async (page: Page) => {
  await expectGameOnScreen(page);
  await dismissUnseenPitch(page);
  await expect(page.getByTestId("score-table").locator("tbody tr")).toHaveCount(2);
};

/** Full names. Phones show short ones, which change once the teams have been read. */
const teamNames = (page: Page) =>
  page
    .getByTestId("score-table")
    .locator("tbody tr td:first-child")
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("title")));

/**
 * A game must never open as a dead "Unknown Team" screen: every way back into /game either
 * brings the game back or says that there is none.
 */
test.describe("Stuck games", { tag: "@once-per-engine" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("a save made in the first moments of a game can be loaded", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "early1" });
    await openLineScore(page);
    const teams = await teamNames(page);
    await page.getByTestId("back-to-home-button").click();
    await page.getByTestId("home-load-saves-button").click();
    await page.getByTestId("load-save-button").first().click();

    await openLineScore(page);
    await expect.poll(() => teamNames(page)).toEqual(teams);
    await expect(page.getByTestId("no-game-new-game-button")).toHaveCount(0);
  });

  test("a 3D game reloaded before its first half inning ends keeps going", async ({ page }) => {
    // Two 3D starts are slow without a graphics card, and this is about the game, not the picture.
    test.setTimeout(180_000);
    await skipDrawing(page);
    await page.addInitScript(() => localStorage.setItem("gameView", JSON.stringify("broadcast")));
    await startGameViaPlayBall(page, { seed: "early-reload" });

    await page.reload();

    const score = page.getByTestId("broadcast-scorebug");
    await expect(score.getByTitle("Visitors")).toContainText("VIS", { timeout: 90_000 });
    await expect(page.getByText("Unknown Team")).toHaveCount(0);
  });

  test("a game reloaded before its first save is written starts again", async ({ page }) => {
    // Until the reload no save can be written, as on a slow phone that has not come to it yet.
    await page.addInitScript(() => {
      if (sessionStorage.getItem("savesWork")) return;
      const { transaction } = IDBDatabase.prototype;
      IDBDatabase.prototype.transaction = function (stores, mode, options) {
        if (mode === "readwrite" && /saves/.test(this.name) && location.pathname === "/game") {
          throw new Error("not yet");
        }
        return transaction.call(this, stores, mode, options);
      };
    });
    await startGameViaPlayBall(page, { seed: "early-reload" });
    await openLineScore(page);
    const teams = await teamNames(page);
    await page.evaluate(() => sessionStorage.setItem("savesWork", "1"));

    await page.reload();

    await openLineScore(page);
    await expect.poll(() => teamNames(page)).toEqual(teams);
    await expect(page.getByTestId("no-game-new-game-button")).toHaveCount(0);
    // It is saved now, so another reload continues it.
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem("gameBeingSaved")), {
        timeout: 15_000,
      })
      .toBeNull();
    await page.reload();
    await openLineScore(page);
    await expect.poll(() => teamNames(page)).toEqual(teams);
  });

  pageTest(
    "the game page says so when there is no game",
    { tag: "@desktop-only" },
    async ({ page }) => {
      const physics: string[] = [];
      page.context().on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith("/assets/physics/")) physics.push(path);
      });
      await page.goto("/game");
      await page.getByTestId("no-game-new-game-button").click();
      await expect(page.getByTestId("exhibition-setup-page")).toBeVisible();
      expect(physics).toEqual([]);
    },
  );
});
