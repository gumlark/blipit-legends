/** Teams of the player's own, from the first one to a game with two of them that is saved. */
import { expect, type Page } from "@playwright/test";

import {
  expectGameOnScreen,
  expectNoRawIdsVisible,
  openPlayer,
  openRoster,
  pressPlayBall,
  pressSave,
  resetAppState,
  saveCurrentGame,
  setFixturePacing,
  waitForLogLines,
  waitForNewGameDialog,
} from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

const list = (page: Page) => page.getByTestId("custom-team-list");

/** Makes a whole team from the list of teams, and waits until it is on the list. */
const makeTeam = async (page: Page, name: string) => {
  await page.getByTestId("manage-teams-create-button").click();
  const field = page.getByTestId("custom-team-name-input");
  await expect(field).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("custom-team-regenerate-defaults-button").click();
  await expect(field).not.toHaveValue("");
  await field.fill(name);
  await pressSave(page);
  await expect(list(page).getByText(name)).toBeVisible({ timeout: 15_000 });
};

test.beforeEach(async ({ page }) => resetAppState(page));

test("a new game leads to the first team, which can be renamed and gets a player", async ({
  page,
}) => {
  await waitForNewGameDialog(page);
  await expect(page.getByText(/no custom teams/i)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("new-game-custom-away-team-select")).toHaveCount(0);
  await page.getByRole("button", { name: /go to manage teams/i }).click();
  await expect(page.getByTestId("manage-teams-screen")).toBeVisible();
  await makeTeam(page, "Original Name");

  await page.getByTestId("custom-team-edit-button").first().click();
  await page.getByTestId("team-step-name").click();
  await page.getByTestId("custom-team-name-input").fill("New Name");
  await openPlayer(page);
  const player = page.getByTestId("custom-team-player-name-input");
  await player.fill("Renamed Rick");
  await page.getByTestId("custom-team-player-done").click();

  // A phone shows one part of the roster, so the bench is not there until it is chosen.
  await openRoster(page);
  const bench = page.getByTestId("roster-switch-bench");
  if (await bench.isVisible()) await bench.click();
  await page.getByTestId("custom-team-add-bench-player-button").click();
  await expect(player).toBeEditable({ timeout: 15_000 });
  await player.fill("New Bench Star");
  await pressSave(page);
  await expect(list(page).getByText("New Name")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Original Name")).toHaveCount(0);

  // All of it is still there after a reload.
  await page.reload();
  await page.getByTestId("custom-team-edit-button").first().click();
  await expect(page.getByTestId("team-editor-title")).toContainText("New Name");
  await openPlayer(page);
  await expect(player).toHaveValue("Renamed Rick");
  await page.getByTestId("custom-team-player-done").click();
  await openRoster(page);
  if (await bench.isVisible()) await bench.click();
  await expect(page.getByText("New Bench Star").first()).toBeVisible();
});

test("two teams made here play a game under their names, also in the saves", async ({ page }) => {
  await page.getByTestId("home-manage-teams-button").click();
  await makeTeam(page, "Golden Foxes");
  await makeTeam(page, "Silver Bears");

  await page.getByTestId("header-home").click();
  await page.getByTestId("home-new-game-button").click();
  await expect(page.getByTestId("new-game-custom-away-team-select")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("new-game-custom-home-team-select")).toBeVisible();
  await setFixturePacing(page, "fast");
  await pressPlayBall(page);
  await expectGameOnScreen(page);
  await waitForLogLines(page, 5, 30_000);
  await expectNoRawIdsVisible(page);

  // The teams can be changed during a game, but only for the next one.
  await page.getByTestId("back-to-home-button").click();
  await page.getByTestId("home-manage-teams-button").click();
  await expect(page.getByText(/apply to future games/i)).toBeVisible();
  await page.getByTestId("header-home").click();
  await page.getByTestId("home-resume-current-game-button").click();
  await expectGameOnScreen(page);

  await saveCurrentGame(page);
  const save = page.getByTestId("saves-list-item").first();
  await expect(save).not.toContainText(/custom:|ct_[a-z0-9]/i);
  await page.getByTestId("saves-modal-close-button").click();
  await page.getByTestId("back-to-home-button").click();
  await page.getByTestId("home-load-saves-button").click();
  await expect(page.getByTestId("saves-page")).toBeVisible();
  await expect(save).toContainText(/Foxes|Bears/);
  await expect(save).not.toContainText(/custom:|ct_[a-z0-9]/i);
  await page.getByTestId("load-save-button").first().click();
  await expectGameOnScreen(page);
  await expectNoRawIdsVisible(page);
});
