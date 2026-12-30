/** The points a player can spend on stats, in the team editor. */
import { expect } from "@playwright/test";

import { editTeam, openPlayer, openWholeNewTeam, resetAppState, saveTeam } from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

test.beforeEach(async ({ page }) => {
  await resetAppState(page);
});

test("a generated team is inside the limit and can be saved", async ({ page }) => {
  await openWholeNewTeam(page, "Cap Compliant Team");
  await saveTeam(page);
  await expect(page.getByTestId("custom-team-list")).toContainText("Cap Compliant Team");
});

test("hitters and pitchers show their own stats and what they add up to", async ({ page }) => {
  await openWholeNewTeam(page);
  const hitter = await openPlayer(page);
  await page.getByTestId("player-tab-ratings").click();
  await expect(page.getByTestId("picture-message")).toHaveText(/^\d+ (of 180 )?points/);
  await expect(hitter.getByText("Contact", { exact: true })).toBeVisible();
  await expect(hitter.getByText("Velocity")).toBeHidden();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByTestId("team-editor-back").click();
  const pitcher = await openPlayer(page, { section: "pitchers" });
  await page.getByTestId("player-tab-ratings").click();
  await expect(page.getByTestId("picture-message")).toHaveText(/^\d+ of 160 points$/);
  await expect(pitcher.getByText("Velocity")).toBeVisible();
  await expect(pitcher.getByText("Contact", { exact: true })).toBeHidden();
});

test("a named cap error opens the hitter and saving at the limit locks only main ratings", async ({
  page,
}) => {
  const team = "Testville QA Comets";
  await openWholeNewTeam(page, team);
  const hitter = await openPlayer(page);
  const name = hitter.getByTestId("custom-team-player-name-input");
  const ratings = page.getByRole("tab", { name: /^Ratings/ });
  const slider = (label: string) => hitter.getByRole("slider", { name: label, exact: true });
  // Check each save's result before the normal helper would accept a confirmation.
  const submit = async () => {
    await page.getByTestId("custom-team-player-done").click();
    await page.getByTestId("custom-team-save-button").click();
  };
  const points = page.getByTestId("picture-message");
  await name.fill("Dylan Baker");
  await ratings.click();
  await slider("Contact").fill("43");
  await slider("Power").fill("50");
  await slider("Speed").fill("50");
  await slider("Fielding").fill("60");
  await slider("Stamina").fill("65");
  await expect(points).toHaveText("173 of 180 points");
  await slider("Contact").fill("51");
  await expect(points).toHaveText("181 of 180 points, 1 too many");
  await submit();

  const problems = page.getByTestId("custom-team-editor-error-summary");
  await expect(problems).toBeFocused();
  await expect(problems).toContainText("Dylan Baker is over the stat cap (181 / 180)");
  await problems.getByRole("button", { name: /Dylan Baker/ }).click();
  await expect(page.getByRole("heading", { name: "Dylan Baker" })).toBeVisible();
  await expect(ratings).toHaveAttribute("aria-selected", "true");
  await hitter.getByRole("button", { name: "Contact down" }).click();
  await expect(points).toHaveText("180 of 180 points");
  await expect(problems).toBeHidden();

  await submit();
  const lock = page.getByRole("alertdialog", { name: "Save and lock the ratings?" });
  await expect(lock).toContainText(/Contact, power, speed .* can’t change/);
  await expect(lock).toContainText("Names, positions and looks still can.");
  await lock.getByRole("button", { name: "Save Team" }).press("Enter");

  const reopen = async (expectedName: string) => {
    await expect(page.getByTestId("team-saved-message")).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await editTeam(page, team);
    await openPlayer(page);
    await expect(name).toHaveValue(expectedName);
    await ratings.click();
    for (const stat of ["Contact", "Power", "Speed"]) {
      const locked = hitter.getByTestId(`locked-${stat.toLowerCase()}`);
      await expect(locked).toHaveText(`${stat}50`);
      await expect(slider(stat)).toHaveCount(0);
    }
  };

  await reopen("Dylan Baker");
  await expect(slider("Fielding")).toHaveValue("60");
  await expect(slider("Stamina")).toHaveValue("65");
  await slider("Fielding").fill("58");
  await slider("Stamina").fill("72");
  await page.getByRole("tab", { name: /^Info/ }).click();
  await name.fill("Dylan QA Baker");
  await submit();
  await reopen("Dylan QA Baker");
  await expect(slider("Fielding")).toHaveValue("58");
  await expect(slider("Stamina")).toHaveValue("72");
});
