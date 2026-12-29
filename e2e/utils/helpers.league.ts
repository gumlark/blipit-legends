import { expect, type Page } from "@playwright/test";

import { resetAppState } from "./helpers.core";
import { importTeamsFixture } from "./helpers.flows";

/** Advance only once the current step is known, then wait for its replacement. */
export async function advanceWizardStep(page: Page): Promise<void> {
  const next = page.getByTestId("wizard-next-button");
  await expect(next).toBeEnabled({ timeout: 10_000 });
  const current = page.getByTestId("league-setup-wizard").locator('[aria-current="step"]');
  await expect(current).toHaveText(/.+/);
  const previous = await current.innerText();
  await next.click();
  await expect(current).not.toHaveText(previous, { timeout: 10_000, useInnerText: true });
}

/** The buttons of the window about short rosters that start the season. */
type ShortRostersAnswer = "Play as is" | "Fill every roster";

/** Answers a short-roster question, then waits until the season page is up. */
const finishCreatingSeason = async (
  page: Page,
  answer: ShortRostersAnswer = "Play as is",
): Promise<void> => {
  const short = page.getByTestId("short-rosters");
  const home = page.getByTestId("season-home");
  await expect(short.or(home).first()).toBeVisible({ timeout: 20_000 });
  if (await short.isVisible()) {
    // The first tap is ignored, the same as every other question window.
    const play = short.getByRole("button", { name: answer });
    await expect(play).toBeVisible();
    await expect(async () => {
      if (await play.isVisible()) await play.click({ timeout: 1_000 });
      await expect(play).toHaveCount(0, { timeout: 300 });
    }).toPass({ timeout: 15_000 });
  }
  await expect(page).toHaveURL(/\/leagues\/(?!new$)[^/]+$/, { timeout: 20_000 });
  await expect(home).toBeVisible({ timeout: 15_000 });
};

/**
 * Navigates to /leagues, starts an all-autogen season via the wizard, and
 * lands on the season home page. Nobody is managed unless `manage` is set.
 */
export async function createAutogenSeason(
  page: Page,
  { manage = false }: { manage?: boolean } = {},
): Promise<void> {
  await resetAppState(page);
  await page.goto("/leagues");
  await expect(page.getByTestId("leagues-hub")).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("hub-start-autogen").click();
  await expect(page).toHaveURL(/\/leagues\/new/, { timeout: 15_000 });

  // Wait for the DB-backed wizard to finish loading and show the Next button.
  await expect(page.getByTestId("wizard-next-button")).toBeVisible({ timeout: 15_000 });

  // Format and Teams come before Review.
  for (let step = 1; step <= 2; step++) {
    await advanceWizardStep(page);
  }

  // Review: choose who to manage, then create the season.
  const picker = page.getByTestId("managed-team-options");
  await picker.selectOption(manage ? { index: 1 } : { label: "Nobody, just watch" });
  await expect(page.getByTestId("create-season-button")).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId("create-season-button").click();
  await finishCreatingSeason(page);
}

/**
 * Imports fixture teams, sets up a mixed-mode league with one of them, managed by the player, and
 * presses the button that creates it. That team has ten players, so the window about short rosters
 * comes next.
 */
export async function startMixedLeague(
  page: Page,
  { name }: { name?: string } = {},
): Promise<void> {
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await page.goto("/leagues/new");
  await expect(page).toHaveURL(/\/leagues\/new/, { timeout: 15_000 });

  // Wait for wizard to be ready.
  await expect(page.getByTestId("wizard-next-button")).toBeVisible({ timeout: 15_000 });

  // Step 1 → Step 2.
  await advanceWizardStep(page);

  // Step 2: select "Mixed" mode, then pick at least one team.
  const mixedRadio = page.locator('input[type="radio"][name="teamMode"][value="mixed"]');
  if (await mixedRadio.count()) {
    await mixedRadio.check();
  } else {
    // Fallback: find by label text.
    await page.getByRole("radio", { name: /mixed/i }).check();
  }

  // Check the first available custom-team checkbox.
  const firstCheckbox = page.locator('input[type="checkbox"]').first();
  await expect(firstCheckbox).toBeVisible({ timeout: 5_000 });
  await firstCheckbox.check();

  await advanceWizardStep(page);

  // The imported team comes first after the empty prompt.
  await page.getByTestId("managed-team-options").selectOption({ index: 1 });
  if (name) await page.getByTestId("season-name-field").fill(name);

  await expect(page.getByTestId("create-season-button")).toBeEnabled({ timeout: 10_000 });
  await page.getByTestId("create-season-button").click();
}

/** The same, and answers that window. Lands on the season home page with a managed team. */
export async function createMixedManagedSeason(
  page: Page,
  { name, rosters }: { name?: string; rosters?: ShortRostersAnswer } = {},
): Promise<void> {
  await startMixedLeague(page, { name });
  await finishCreatingSeason(page, rosters);
}

/**
 * The pitch a kept league game is at, after asking the page to keep it now. Without an id, that
 * of the league game played last. -1 when it isn't kept.
 */
export const pitchesKept = (page: Page, seasonGameId?: string): Promise<number> =>
  page.evaluate((id) => {
    window.dispatchEvent(new Event("pagehide"));
    const key = `seasonGameInProgress:${id ?? localStorage.getItem("seasonGameWasLast")}`;
    const kept = JSON.parse(localStorage.getItem(key) ?? "null");
    return Number(kept?.stateSnapshot.state.pitchKey ?? -1);
  }, seasonGameId);

/** Simulates the playoffs from the season page, one game at a time, until there is a champion. */
export async function playPlayoffs(page: Page, { mostGames = 3 } = {}): Promise<void> {
  const champion = page.getByTestId("champion-card");
  const simulate = page.getByTestId("simulate-playoff-game");
  const played = page.getByRole("link", { name: /^Game \d:/ });
  for (let game = 1; game <= mostGames && !(await champion.isVisible()); game++) {
    await simulate.first().click();
    await expect(played).toHaveCount(game, { timeout: 30_000 });
    // Either the next game can be simulated, or the season is over.
    await expect(simulate.or(champion).first()).toBeVisible();
    if (await simulate.first().isVisible()) await expect(simulate.first()).toBeEnabled();
  }
  await expect(champion).toBeVisible({ timeout: 15_000 });
}
