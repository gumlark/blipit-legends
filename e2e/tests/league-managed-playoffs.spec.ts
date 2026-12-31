import { expect, type Locator, type Page, test } from "@playwright/test";

import { advanceWizardStep, importTeamsFixture, resetAppState } from "../utils/helpers";
import { answerQuestion } from "../utils/helpers.questions";

const original = "Staging QA League";
const renamed = "Staging QA Playoffs";
const gameTimeout = { timeout: 30_000 };

async function createLeague(page: Page) {
  await resetAppState(page);
  await importTeamsFixture(page, "full-squad-teams.json", { minTeams: 2 });
  await page.goto("/leagues/new");
  const wizard = page.getByTestId("league-setup-wizard");
  for (const name of ["8 teams", "14 games", "Four-team playoffs"]) {
    await wizard.getByRole("radio", { name, exact: true }).check();
  }
  await expect(wizard.getByText("56 games in all.")).toBeVisible();
  await advanceWizardStep(page);

  // The second seed is read-only. Set it in this test's saved wizard draft.
  await page.evaluate(() => {
    const key = "league_wizard_v1";
    const draft = JSON.parse(sessionStorage.getItem(key)!);
    sessionStorage.setItem(key, JSON.stringify({ ...draft, autogenSeed: "playoff-rosters" }));
  });
  await page.reload();
  await wizard.getByRole("radio", { name: "Mixed" }).check();
  await wizard.getByRole("checkbox", { name: "Visitors", exact: true }).check();
  await wizard.getByText("Advanced", { exact: true }).press("Enter");
  await wizard.getByTestId("master-seed-input").fill("playoff-season");
  await expect(wizard.getByLabel("Autogen seed", { exact: true })).toHaveValue("playoff-rosters");
  await advanceWizardStep(page);

  for (const text of ["8 teams, 14 games each", "Four-team playoffs", "Mixed (1 handpicked)"]) {
    await expect(wizard.getByText(text, { exact: true })).toBeVisible();
  }
  const picker = wizard.getByTestId("managed-team-options");
  await expect(picker.locator('option[value^="generated:"]')).toHaveCount(7);
  await expect(picker.locator('option[value^="own:"]')).toHaveText(["Visitors"]);
  await picker.selectOption({ label: "Visitors" });
  await wizard.getByTestId("season-name-field").fill(original);
  await wizard.getByTestId("create-season-button").click();

  // The fixture has sixteen players. The short-roster window guards against double taps.
  const play = page.getByTestId("short-rosters").getByRole("button", { name: "Play as is" });
  await expect(play).toBeVisible();
  await expect(async () => {
    if (await play.isVisible()) await play.click({ timeout: 1_000 });
    await expect(play).toBeHidden({ timeout: 300 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByTestId("managed-team")).toContainText("Visitors", gameTimeout);
}

async function renameLeague(page: Page) {
  const heading = page.getByRole("heading", { level: 1 });
  const rename = page.getByRole("button", { name: "Rename season" });
  const input = page.getByTestId("season-name-input");
  await expect(heading).toContainText(original);
  await rename.click();
  await input.fill(renamed);
  await input.press("Enter");
  await expect(heading).toContainText(renamed);
  await page.reload();
  await expect(heading).toContainText(renamed);
  await rename.click();
  await expect(input).toHaveValue(renamed);
  await input.fill("");
  await page.getByRole("button", { name: "Save season name" }).click();
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await expect(input).toHaveAccessibleDescription("Enter a name.");
  const error = page.getByRole("alert").filter({ hasText: "Enter a name." });
  await expect(error).toBeVisible();
  await expect(error).toHaveCSS("color", "rgb(255, 112, 112)");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(rename).toBeFocused();
  await expect(heading).toContainText(renamed);
  await expect(error).toHaveCount(0);
}

async function playToPostseason(page: Page) {
  const title = "Play to the playoffs?";
  const skip = page.getByRole("button", { name: "Play to the playoffs", exact: true });
  await skip.click();
  const warning = page.getByRole("alertdialog", { name: title, exact: true });
  await expect(warning).toContainText(/your team.+without you managing them/i);
  const cancel = warning.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await answerQuestion(page, title, "Cancel");
  await expect(warning).toBeHidden();
  await expect(page.getByText("Day 1 / 14", { exact: true })).toBeVisible();
  await skip.click();
  await answerQuestion(page, title, "Play to the playoffs");
  await expect(page.getByTestId("playoffs-card")).toBeVisible({ timeout: 300_000 });

  // Count actual finished games, including ties, before playing a single semifinal.
  await page.getByTestId("season-nav-schedule").click();
  await page.getByLabel("Schedule day", { exact: true }).selectOption("all");
  const scores = page.getByRole("link", { name: /Open the box score/ });
  await expect(scores).toHaveCount(56);
  await expect(page.getByRole("link", { name: /Visitors.*Open the box score/ })).toHaveCount(14);
  await page.getByRole("button", { name: /^Back to season/ }).click();
  const rows = page.getByRole("table", { name: "Standings" }).locator("tbody tr");
  await expect(rows).toHaveCount(8);
  const place = (await rows.allTextContents()).findIndex((text) => text.includes("Your team")) + 1;
  expect(place).toBeGreaterThan(0);
  const cells = rows.nth(place - 1).getByRole("cell");
  await expect(cells.first()).toContainText("Visitors");
  const wins = Number(await cells.nth(1).innerText());
  const losses = Number(await cells.nth(2).innerText());
  const ties = 14 - wins - losses;
  expect(ties).toBeGreaterThanOrEqual(0);
  return { place, record: [wins, losses, ...(ties ? [ties] : [])].join("–") };
}

const results = (card: Locator) => card.getByRole("link", { name: /^Game \d+:/ });

async function simulateOne(page: Page, card: Locator, number: number, round: string) {
  const simulate = card.getByTestId("simulate-playoff-game");
  await expect(simulate).toBeEnabled(gameTimeout);
  const managed = await card.getByTestId("play-playoff-game").isVisible();
  await simulate.click();
  if (managed) await answerQuestion(page, `Simulate game ${number} of ${round}?`, "Simulate game");
  await expect(results(card)).toHaveCount(number, gameTimeout);
}

async function playSemifinals(page: Page, missed: boolean) {
  const semis = [page.getByTestId("semi1-card"), page.getByTestId("semi2-card")];
  for (const semi of semis) await expect(semi).toBeVisible();
  await expect(page.getByTestId("final-card")).toBeHidden();
  if (missed) {
    const bracket = page.getByTestId("playoffs-card");
    await expect(bracket).toContainText("Your Visitors missed the playoffs");
  }
  for (const day of [1, 2]) {
    if (missed) {
      await page.getByRole("button", { name: "Simulate today's games" }).click();
      for (const semi of semis) await expect(results(semi)).toHaveCount(day, gameTimeout);
    } else {
      // The day shortcut is absent while the player's own series is live.
      for (const semi of semis) await simulateOne(page, semi, day, "your semifinal");
    }
  }
  const finalists: string[] = [];
  for (const semi of semis) {
    const status = semi.getByRole("status");
    await expect(status).toHaveText(/Tied 1–1|won it 2–0/);
    if ((await status.innerText()).includes("Tied")) {
      await simulateOne(page, semi, 3, "your semifinal");
    }
    await expect(status).toHaveText(/won it 2–[01] and reached the final/);
    finalists.push((await status.innerText()).split(" won it ")[0]);
  }
  return finalists;
}

test(
  "managed league through the title game",
  { tag: ["@league", "@desktop-only"] },
  async ({ page }) => {
    test.setTimeout(480_000);
    await createLeague(page);
    await renameLeague(page);
    const { place, record } = await playToPostseason(page);
    const finalists = await playSemifinals(page, place > 4);

    const final = page.getByTestId("final-card");
    for (const name of finalists) await expect(final.getByRole("status")).toContainText(name);
    await simulateOne(page, final, 1, "the final");
    const champion = page.getByTestId("champion-card");
    if (finalists.includes("Visitors")) {
      for (let n = 2; n <= 5; n++) {
        await simulateOne(page, final, n, "the final");
        if ((await final.getByRole("status").innerText()).includes("won it")) break;
      }
    } else {
      await page.getByTestId("simulate-rest-button").click();
      await answerQuestion(page, "Simulate all games left?", "Simulate all");
    }
    await expect(champion).toBeVisible({ timeout: 90_000 });
    if (place > 4) {
      await expect(champion).toContainText(
        `Your team, Visitors, came ${place}th in the regular season at ${record}.`,
      );
    }

    await expect(page.getByTestId("playoffs-card")).toBeVisible();
    const games = results(final);
    await expect(games.nth(2)).toBeVisible();
    const count = await games.count();
    expect(count).toBeGreaterThanOrEqual(3);
    expect(count).toBeLessThanOrEqual(5);
    const series = `3–${count - 3}`;
    await expect(champion).toContainText(`${series} in the final.`);

    const clincher = games.last();
    const summary = await clincher.getAttribute("aria-label");
    const winner = await champion.getByRole("heading", { level: 2 }).textContent();
    expect(winner).toBeTruthy();
    expect(finalists).toContain(winner);
    await expect(final.getByRole("status")).toHaveText(`${winner} won it ${series}.`);
    await clincher.click();
    await expect(page.getByText(`The final, game ${count}`)).toBeVisible();
    const box = page.getByTestId("box-line-score");
    const runs = await box
      .getByRole("columnheader", { name: "Runs" })
      .evaluate((th) => (th as HTMLTableCellElement).cellIndex);
    const scores = await box.locator("tbody tr").evaluateAll(
      (rows, index) =>
        rows.map((row) => {
          const cells = row.querySelectorAll("td");
          return { team: cells[0].title, runs: Number(cells[index].textContent) };
        }),
      runs,
    );
    expect(scores).toHaveLength(2);
    const [away, home] = scores;
    expect(away.runs).not.toBe(home.runs);
    expect(away.runs > home.runs ? away.team : home.team).toBe(winner);
    const line = scores.map(({ team, runs }) => `${team} ${runs}`).join(", ");
    expect(summary).toBe(`Game ${count}: ${line}. Open the box score`);
  },
);
