/** Follow the selected starter from setup into the game. Eligibility is covered by ExhibitionSetupPage. */
import { expect } from "@playwright/test";

import {
  disableAnimations,
  expectGameOnScreen,
  openClassicPanel,
  pressSave,
  resetAppState,
  setFixturePacing,
  waitForLogLines,
  waitForNewGameDialog,
} from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

/** Helper: create and save a custom team, then return to the home screen. */
async function createAndSaveTeam(
  page: Parameters<typeof resetAppState>[0],
  name: string,
): Promise<void> {
  await page.getByTestId("home-manage-teams-button").click();
  await expect(page.getByTestId("manage-teams-screen")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("manage-teams-create-button").click();
  await expect(page.getByTestId("custom-team-name-input")).toBeVisible({ timeout: 5_000 });
  await page.getByTestId("custom-team-regenerate-defaults-button").click();
  await expect(page.getByTestId("custom-team-name-input")).not.toHaveValue("", {
    timeout: 3_000,
  });
  await page.getByTestId("custom-team-name-input").fill(name);
  await pressSave(page);
  await expect(page.getByTestId("custom-team-list").getByText(name)).toBeVisible({
    timeout: 5_000,
  });
  await page.getByTestId("header-home").click();
  await expect(page.getByTestId("home-screen")).toBeVisible({ timeout: 10_000 });
}

test.describe("Starting pitcher selector — Exhibition Setup page", { tag: "@desktop-only" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await disableAnimations(page);
  });

  test("selecting a starter and starting the game applies the chosen pitcher", async ({ page }) => {
    await setFixturePacing(page, "fast");
    await createAndSaveTeam(page, "SP Apply Home");
    await createAndSaveTeam(page, "SP Apply Away");

    await waitForNewGameDialog(page);
    await expect(
      page.getByTestId("new-game-custom-away-team-select").locator("option"),
    ).toHaveCount(2, { timeout: 5_000 });

    // Manage the away team and read all SP-eligible options.
    await page.locator('input[name="managed"][value="0"]').check();
    await expect(page.getByTestId("starting-pitcher-select")).toBeVisible({ timeout: 3_000 });

    // Read the options and capture the text of the first SP-eligible pitcher (the default
    // selected starter).  Default rosters always place the sole SP at index 0, so the first
    // option is always the SP.  We store the name to assert it appears in the SubstitutionPanel
    // after the game starts.
    const options = page.getByTestId("starting-pitcher-select").locator("option");
    const firstOptionText = await options.first().textContent();
    // Strip the role suffix "(SP)" to get the bare pitcher name for the UI assertion below.
    const chosenPitcherName = (firstOptionText ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim();
    expect(chosenPitcherName).toBeTruthy();

    // Start the game with the chosen (default) starter.
    await page.getByTestId("seed-input").fill("sp-select1");
    await page.getByTestId("play-ball-button").click();
    await expectGameOnScreen(page);
    await waitForLogLines(page, 2);

    // Enable manager mode so the Substitution button is rendered, then open the panel
    // to confirm "Current:" shows the pitcher we selected pregame.
    await openClassicPanel(page);
    await page.getByTestId("manager-mode-toggle").check();
    await page.getByRole("button", { name: "Substitution" }).click();
    await expect(page.getByTestId("substitution-panel")).toBeVisible({ timeout: 5_000 });

    // The panel shows "Current: <pitcher name>" in the Pitching Change section.
    await expect(page.getByTestId("substitution-panel")).toContainText(
      `Current: ${chosenPitcherName}`,
    );
  });
});
