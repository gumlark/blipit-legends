/** Ways through the team editor: its guide, a team's page and its players' screens. */
import { errors, expect, type Locator, type Page } from "@playwright/test";

import { goAhead } from "./helpers.core";

type RosterSection = "lineup" | "bench" | "pitchers";

/** Opens the guide for a new team from the home screen. */
export const openNewTeam = async (page: Page): Promise<void> => {
  await page.getByTestId("home-manage-teams-button").click();
  await page.getByTestId("manage-teams-create-button").click();
  await expect(page.getByTestId("custom-team-name-input")).toBeVisible({ timeout: 15_000 });
};

/** Opens the guide for a new team and lets the game make the whole team. */
export const openWholeNewTeam = async (page: Page, name?: string): Promise<void> => {
  await openNewTeam(page);
  await page.getByTestId("custom-team-regenerate-defaults-button").click();
  await expect(page.getByTestId("custom-team-name-input")).not.toHaveValue("");
  if (name) await page.getByTestId("custom-team-name-input").fill(name);
};

/** Presses Save. A player's own screen has no such button, so this closes it first. */
export const pressSave = async (page: Page): Promise<void> => {
  const done = page.getByTestId("custom-team-player-done");
  const save = page.getByTestId("custom-team-save-button");
  await expect(done.or(save).first()).toBeVisible();
  if (await done.isVisible()) await done.click();
  await save.click();
  // A new team asks before its ratings are locked. An edit, or a save that
  // still has problems, does not.
  const lock = page.getByRole("alertdialog", { name: "Save and lock the ratings?" });
  const landed = page.getByTestId("team-saved-message");
  const problems = page.getByTestId("custom-team-editor-error-summary");
  await expect(lock.or(landed).or(problems).first()).toBeVisible({ timeout: 15_000 });
  if (await lock.isVisible()) await goAhead(page);
};

/** Saves the team and waits until the list says so. */
export const saveTeam = async (page: Page): Promise<void> => {
  await pressSave(page);
  await expect(page.getByTestId("team-saved-message")).toBeVisible({ timeout: 15_000 });
};

/** Opens a saved team's page from the list of teams. */
export const editTeam = async (page: Page, name: string): Promise<void> => {
  const row = page.getByTestId("custom-team-list-item").filter({ hasText: name });
  await row.getByTestId("custom-team-edit-button").click();
  await expect(page.getByTestId("team-step-name")).toBeVisible({ timeout: 15_000 });
};

/** Wait for the editor's own navigation, including a pending Back from a player. */
const showSection = async (page: Page, section: RosterSection): Promise<Locator> => {
  const step = page.getByTestId("team-step-players");
  await expect(step).toBeVisible({ timeout: 15_000 });
  if (!(await step.getAttribute("aria-current"))) await step.click();
  // Without a graphics card, drawing the player in 3D can hold up the page for five seconds.
  await expect(step).toHaveAttribute("aria-current", /^(step|page)$/, { timeout: 15_000 });

  // Narrow screens keep just one of the three lists mounted.
  const list = page.getByTestId(`custom-team-${section}-section`);
  const toggle = page.getByTestId(`roster-switch-${section}`);
  await expect(list.or(toggle).first()).toBeVisible({ timeout: 15_000 });
  if (!(await list.isVisible())) {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
  }
  await expect(list).toBeVisible({ timeout: 15_000 });
  return list;
};

/** Shows the lineup, with the bench and pitchers beside it where they fit. */
export const openRoster = (page: Page): Promise<Locator> => showSection(page, "lineup");

/** Opens the screen of one player on the list that shows. */
export const openPlayer = async (
  page: Page,
  { section = "lineup", at = 0 }: { section?: RosterSection; at?: number } = {},
): Promise<Locator> => {
  const list = await showSection(page, section);
  const row = list.getByTestId("custom-team-open-player").nth(at);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const id = await row.getAttribute("id");
  expect(id).toMatch(/^open-player-.+/);
  const isPlayer = (url: URL) => `open-player-${url.searchParams.get("player")}` === id;

  // WebKit can retry a detached button after navigation has already succeeded.
  // Never navigate back or click the row again while the player's screen mounts.
  try {
    await row.click({ timeout: 15_000 });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError) || !isPlayer(new URL(page.url()))) throw error;
  }
  await expect(page).toHaveURL(isPlayer, { timeout: 15_000 });
  const screen = page.getByTestId("custom-team-player-screen");
  await expect(screen).toBeVisible({ timeout: 15_000 });
  return screen;
};
