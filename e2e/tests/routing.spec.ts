/**
 * Getting around the app in a real browser: each button and each address opens its own page, and
 * the logo, Back and Resume lead where they say. What a page then shows has tests of its own.
 */

import { expect, type Page } from "@playwright/test";

import {
  dismissUnseenPitch,
  gameScore,
  importTeamsFixture,
  openSavesModal,
  pitchNow,
  resetAppState,
  startGameViaPlayBall,
} from "../utils/helpers";
import { formTest as test } from "../utils/helpers.pages";

const home = (page: Page) => page.getByTestId("home-screen");
const help = (page: Page) => page.getByRole("heading", { level: 1, name: "How to Play" });

test.beforeEach(async ({ page }) => resetAppState(page));

test("the buttons on home lead to their pages, and the logo and Back lead home", async ({
  page,
}) => {
  for (const [button, address, screen] of [
    ["home-new-game-button", "/exhibition/new", page.getByTestId("play-ball-button")],
    ["home-load-saves-button", "/saves", page.getByTestId("saves-page-empty")],
    ["home-manage-teams-button", "/teams", page.getByTestId("manage-teams-screen")],
    ["home-browse-leagues-button", "/leagues", page.getByTestId("leagues-hub")],
  ] as const) {
    for (const wayHome of ["logo", "Back"]) {
      await page.getByTestId(button).click();
      await expect(page).toHaveURL(address);
      await expect(screen).toBeVisible();
      await expect(home(page)).toBeHidden();
      if (wayHome === "logo") {
        await expect(page.locator('a[href="/"]')).toHaveCount(1);
        await page.getByTestId("header-home").click();
      } else await page.goBack();
      await expect(home(page)).toBeVisible();
      await expect(page).toHaveURL("/");
    }
  }

  // Nothing has been started, so there is nothing to go on with.
  await expect(page.getByTestId("home-continue-season-button")).toHaveCount(0);
  await expect(page.getByTestId("home-resume-current-game-button")).toHaveCount(0);

  // The help is a site of its own, with its own way home.
  await page.getByTestId("home-help-button").click();
  await expect(page).toHaveURL(/\/help\/?$/);
  await expect(help(page)).toBeVisible();
  await page.goBack();
  await expect(home(page)).toBeVisible();
  await page.getByTestId("home-help-button").click();
  await page.getByRole("link", { name: "← Home" }).click();
  await expect(home(page)).toBeVisible();
});

test("each address opens its own page", async ({ page }) => {
  for (const [address, screen] of [
    ["/teams", page.getByTestId("manage-teams-screen")],
    ["/teams/new", page.getByTestId("manage-teams-editor-shell")],
    ["/teams/nonexistent/edit", page.getByText(/team not found/i)],
    ["/saves", page.getByTestId("saves-page")],
    ["/help", help(page)],
    ["/this-path-does-not-exist", home(page)],
  ] as const) {
    await page.goto(address);
    await expect(screen, address).toBeVisible();
  }
  await expect(page).toHaveURL("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.goto("/game");
  await expect(page.getByRole("status").filter({ hasText: "No game in progress" })).toBeVisible();
  await expect(gameScore(page)).toHaveCount(0);
  await page.getByRole("button", { name: "New game", exact: true }).click();
  await expect(page).toHaveURL("/exhibition/new");

  // Each visit is offered a game of its own.
  const seed = page.getByTestId("seed-input");
  await expect(seed).not.toHaveValue("");
  const first = await seed.inputValue();
  await page.goto("/exhibition/new");
  await expect(seed).not.toHaveValue("");
  await expect(seed).not.toHaveValue(first);
});

test("the team editor has addresses of its own", async ({ page }) => {
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await page.goto("/teams");
  await page.getByTestId("manage-teams-create-button").click();
  await expect(page).toHaveURL("/teams/new");
  await expect(page.getByTestId("manage-teams-editor-shell")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("manage-teams-screen")).toBeVisible();

  await page.getByTestId("custom-team-edit-button").first().click();
  await expect(page).toHaveURL(/\/teams\/[^/]+\/edit$/);
  const title = page.getByTestId("team-editor-title");
  await expect(title).not.toBeEmpty();
  const name = (await title.textContent())!;
  await page.reload();
  await expect(title).toHaveText(name);
});

test("a game stops while the player is on home, and Resume goes on with it", async ({ page }) => {
  await startGameViaPlayBall(page, { seed: "routing-pause1", pacing: "fast" });
  await expect(page).toHaveURL("/game");
  await expect.poll(() => pitchNow(page), { timeout: 30_000 }).toBeGreaterThan(1);
  // A closed dialog must not leave the page behind it out of reach.
  await openSavesModal(page);
  await page.getByTestId("saves-modal-close-button").click();

  const left = await pitchNow(page);
  await page.getByTestId("back-to-home-button").click();
  await expect(home(page)).toBeVisible();
  await expect(page).toHaveURL("/");
  await expect(gameScore(page)).toHaveCount(0);
  await expect(page.getByTestId("field-view")).toHaveCount(0);
  await page.waitForTimeout(2_000);

  // A new game can still be set up beside it.
  await page.getByTestId("home-new-game-button").click();
  await expect(page.getByTestId("play-ball-button")).toBeVisible();
  await page.goBack();

  await page.getByTestId("home-resume-current-game-button").click();
  await expect(page).toHaveURL("/game");
  await expect(gameScore(page)).toBeVisible();
  // One pitch may have been on its way, and one more is thrown while the page opens.
  expect(await pitchNow(page)).toBeLessThanOrEqual(left + 2);
  await expect(async () => {
    await dismissUnseenPitch(page);
    expect(await pitchNow(page)).toBeGreaterThan(left);
  }).toPass({ timeout: 30_000 });
});

test("an incomplete game link survives reload and Back from Leagues", async ({ page }) => {
  const address = "/game/league/?day=3";
  const heading = page.getByRole("heading", { level: 1, name: "Game not found" });
  await page.goto(address);
  await expect(heading).toBeFocused();
  await expect(page.getByTestId("header-home")).toHaveAttribute("href", "/");
  await expect(page.locator('a[href="/"]')).toHaveCount(1);
  await page.reload();
  await expect(page).toHaveURL(address);
  await expect(heading).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Go to Leagues" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("leagues-hub")).toBeVisible();
  await expect(page).toHaveURL("/leagues");

  await page.goBack();
  await expect(page).toHaveURL(address);
  await expect(heading).toBeFocused();
});
