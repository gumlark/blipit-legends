import { expect, type Page } from "@playwright/test";

import {
  clickWithRetry,
  importHistoryFixture,
  importTeamsFixture,
  playerRow,
  playerRowButton,
  resetAppState,
} from "../utils/helpers";
import { pageTest as test } from "../utils/helpers.pages";

/**
 * Career stats in a real browser, one visit per stored history. How the numbers are worked out has
 * unit tests in packages/league, how the pages show them in src/features/careerStats.
 */

const card = (page: Page) => page.getByTestId("player-career-page");

/** The team shows up once the imported games have been read. */
const chooseTeam = async (page: Page, team: string) => {
  const teams = page.getByTestId("career-stats-team-select");
  await expect(teams.locator(`option[value="${team}"]`)).toBeAttached();
  await teams.selectOption(team);
};

test.beforeEach(async ({ page }) => resetAppState(page));

test("before the first game the pages say so", async ({ page }) => {
  await expect(page.getByTestId("home-career-stats-button")).toHaveCount(0);
  const intro = page.getByTestId("home-stats-intro");
  await expect(intro).toHaveAccessibleName(/career stats/i);
  await intro.click();
  await expect(page.getByTestId("career-stats-no-teams")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("career-stats-team-select")).toHaveCount(0);

  await page.goto("/stats/test_team/players/unknown");
  await expect(page.getByTestId("player-card")).toContainText("No games yet");
  await expect(page.getByRole("button", { name: /^(batting|pitching)$/i })).toHaveCount(0);
});

test("home leads to a team's batters and pitchers, and to each player's own games", async ({
  page,
}) => {
  await importHistoryFixture(page, "career-stats-history.json");
  // This team has the same players in its roster, for the way from one to the next.
  await importTeamsFixture(page, "career-stats-e2e-team.json");
  await page.goto("/");
  await page.getByTestId("home-career-stats-button").click();
  await expect(page).toHaveURL(/\/stats/);
  await chooseTeam(page, "e2e_home_team");

  await page.getByTestId("career-stats-batting-tab").click();
  await expect(playerRowButton(page, "M. Contact")).toBeVisible();
  await clickWithRetry(() => playerRowButton(page, "J. Slugger"));
  await expect(page).toHaveURL("/stats/e2e_home_team/players/e2e_batter_slugger");
  await expect(card(page)).toContainText("J. Slugger");
  await expect(
    page.getByRole("table", { name: "Batting by season" }).getByRole("row", { name: /^Exhib/ }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Game log" })).toBeVisible();
  // Who never pitched has no such button.
  await expect(page.getByRole("button", { name: /^pitching$/i })).toHaveCount(0);
  await page.goBack();

  await page.getByTestId("career-stats-pitching-tab").click();
  await expect(playerRow(page, "A. Ace")).toContainText("6.0");
  await expect(playerRow(page, "A. Ace")).toContainText("4.50");
  await expect(playerRow(page, "S. Setup")).toBeVisible();
  await clickWithRetry(() => playerRowButton(page, "C. Closer"));
  const pitching = page.getByRole("table", { name: "Pitching by season" });
  await expect(pitching).toBeVisible();
  const [headers, cells] = await Promise.all([
    pitching.locator("thead th").allTextContents(),
    pitching
      .getByRole("row", { name: /^Exhib/ })
      .locator("th, td")
      .allTextContents(),
  ]);
  expect(cells[headers.indexOf("IP")]).toBe("1.0");
  expect(cells[headers.indexOf("SV")]).toBe("1");
  await expect(page.getByRole("button", { name: /^batting$/i })).toHaveCount(0);

  await page.goto("/stats/ct_e2e_career/players/e2e_batter_slugger");
  await expect(page.getByTestId("player-career-prev")).toBeVisible();
  await page.getByTestId("player-career-next").click();
  await expect(page).toHaveURL(/e2e_batter_contact$/);
  await expect(card(page)).toContainText("M. Contact");
});

test("a team's summary and leaders add up, and a leader opens the player's page", async ({
  page,
}) => {
  // Three games, 7:3, 3:5 and 6:2. P. NoQualify has 4 at-bats and R. Reliever 3 outs, too few.
  await importTeamsFixture(page, "fixture-teams.json", { minTeams: 2 });
  await importHistoryFixture(page, "team-summary-history.json");
  await page.goto("/stats");
  await chooseTeam(page, "e2e_summary_team");
  for (const [number, value] of [
    ["wl", "2-1"],
    ["rs", "16"],
    ["ra", "10"],
    ["diff", "+6"],
    ["streak", "W1"],
    ["last10", "2-1"],
  ])
    await expect(page.getByTestId(`summary-${number}`), number).toHaveText(value);
  for (const [leader, name] of [
    ["avg", "J. Qualify"],
    ["era", "A. Starter"],
    ["saves", "R. Reliever"],
    ["hr", "J. Qualify"],
  ])
    await expect(page.getByTestId(`${leader}-leader-card`), leader).toContainText(name);

  await clickWithRetry(() => page.getByTestId("hr-leader-card"));
  await expect(page).toHaveURL(/e2e_batter_qualify$/);
  await expect(card(page)).toContainText("J. Qualify");
});
