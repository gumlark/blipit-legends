/**
 * Test Classic Manager Mode, then cover session recovery and snapshot conversion.
 * Runs on desktop only (playwright.config.ts).
 */
import { expect, type Page, test } from "@playwright/test";

import { loadScenario, openIn } from "../utils/broadcastManager";
import {
  captureGameSignature,
  createMixedManagedSeason,
  dismissUnseenPitch,
  gameScore,
  goAhead,
  importTeamsFixture,
  loadLocalSaveByName,
  openClassicPanel,
  openSavesModal,
  pitchesKept,
  playbackButton,
  resetAppState,
  seedSaveFixture,
  setFixturePacing,
  showEveryPitch,
  startGameViaPlayBall,
  waitForLogLines,
} from "../utils/helpers";

const panelOf = (page: Page) => page.getByTestId("manager-decision-panel");
const logOf = (page: Page) => page.getByTestId("play-by-play-log");

/** Two outs in the seventh, a runner on second and the home manager in the field. */
const startWithQuestion = async (page: Page): Promise<void> => {
  await openIn(page, "classic");
  await loadScenario(page, { question: "intentional walk" });
  await expect(panelOf(page)).toContainText("Issue an intentional walk?", { timeout: 15_000 });
};

test.describe("Classic Manager Mode", () => {
  test("the game holds for a decision, players can change, and an answer lets it go on", async ({
    page,
  }) => {
    await page.clock.install();
    await startWithQuestion(page);
    await showEveryPitch(page);
    await page.clock.runFor(5_000);
    await expect(logOf(page)).toContainText("No pitches since the game was opened");
    await openClassicPanel(page);
    const button = page.getByRole("button", { name: /^substitution$/i });
    const change = page.getByRole("button", { name: /^change pitcher$/i });

    await button.click();
    await expect(change).toBeEnabled();
    await change.click();
    // A change becomes public after the broadcast introduces the player.
    await expect(logOf(page)).toContainText(/now pitching/, { timeout: 30_000 });
    await expect(panelOf(page)).toContainText("Issue an intentional walk?");

    // The new reliever owes three batters, but a hitter can still come off the bench.
    await openClassicPanel(page);
    await button.click();
    await expect(change).toBeDisabled();
    await expect(change).toHaveAccessibleDescription(
      "The pitcher must face 3 more batters or finish the half-inning.",
    );
    const subIn = page.getByRole("button", { name: /^sub in$/i });
    await expect(subIn).toBeEnabled();
    await subIn.click();
    await expect(logOf(page)).toContainText(/ in for /, { timeout: 30_000 });
    await expect(panelOf(page)).toContainText("Issue an intentional walk?");

    // The hitter who left keeps a line under the one who came in.
    await page.getByTestId("team-tab-home").click();
    await expect(page.locator('[data-testid^="former-batter-row-"]')).toHaveCount(1);

    await panelOf(page).getByRole("button", { name: "Yes, walk them" }).click();
    await expect(logOf(page)).toContainText("manager issues an intentional walk");
  });

  test("a hidden tab gets a notification", { tag: "@chromium-only" }, async ({ page, context }) => {
    await context.grantPermissions(["notifications"]);
    const said: string[] = [];
    page.on("console", (message) => said.push(message.text()));
    await startWithQuestion(page);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect
      .poll(() => said.some((line) => line.includes('showManagerNotification — kind="ibb"')))
      .toBe(true);
  });

  test("a whole game ends with the score of its line score, and counts once", async ({ page }) => {
    test.setTimeout(180_000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    await startGameViaPlayBall(page, {
      seed: "whole",
      teamsFixture: "full-squad-teams.json",
      pacing: "instant",
    });
    await expect(page.getByTestId("bug-final")).toBeVisible({ timeout: 75_000 });
    await expect(page.getByTestId("game-over-banner")).toBeVisible();
    await waitForLogLines(page, 100);
    const rows = await page
      .getByTestId("score-table")
      .locator("tbody tr")
      .evaluateAll((teams) =>
        teams.map((team) => [...team.querySelectorAll("td")].map((cell) => cell.textContent)),
      );
    expect(rows).toHaveLength(2);
    for (const cells of rows) {
      // The name, the innings, a divider, runs, hits and errors. A half that wasn't played has none.
      const byInning = cells.slice(1, -4).map((runs) => Number(runs) || 0);
      expect(byInning.reduce((sum, runs) => sum + runs, 0)).toBe(Number(cells.at(-3)));
      expect(cells.at(-1)).toMatch(/^\d+$/);
    }

    // It can't be taken up again, and starts the players' career records.
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("home-screen")).toBeVisible();
    await expect(page.getByTestId("home-resume-current-game-button")).toBeHidden();
    await page.getByTestId("home-career-stats-button").click();
    await expect(page.getByTestId("career-stats-batting-tab")).toBeVisible();
    await expect(page.locator("table tbody").getByRole("button").first()).toBeVisible();
    expect(problems).toEqual([]);

    /** The documents of a collection on the disk, after `change` was made to them. */
    const onDisk = (collection: string, change: "read" | "uncount" | "clear" = "read") =>
      page.evaluate(
        async ([name, action]) => {
          const done = <T>(request: IDBRequest<T>) =>
            new Promise<T>((resolve, reject) => {
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
          const all = await indexedDB.databases();
          const found = all.find((db) =>
            new RegExp(`ballgame--\\d+--${name}$`).test(db.name ?? ""),
          );
          const db = await done(indexedDB.open(found!.name!));
          const docs = db.transaction("docs", "readwrite").objectStore("docs");
          if (action === "clear") await done(docs.clear());
          if (action === "uncount")
            for (const doc of await done(docs.getAll()))
              await done(docs.put({ ...doc, status: "final", updated: 1_000 }));
          const rows = await done(docs.getAll());
          db.close();
          return rows.map((row) => String(row.status ?? row.id));
        },
        [collection, change] as const,
      );
    await expect.poll(() => onDisk("engineGames"), { timeout: 20_000 }).toEqual(["settled"]);
    const counted = await onDisk("completedGames");
    expect(counted).toHaveLength(1);

    // As if the app had closed between storing the result and counting it.
    await page.goto("/help/");
    await onDisk("completedGames", "clear");
    expect(await onDisk("engineGames", "uncount")).toEqual(["final"]);
    await page.goto("/");
    await expect.poll(() => onDisk("completedGames"), { timeout: 20_000 }).toEqual(counted);
    await expect.poll(() => onDisk("engineGames")).toEqual(["settled"]);
  });

  test("the seed under the play-by-play starts the same game again, another seed doesn't", async ({
    page,
  }) => {
    const teams = ["ct_fixture_away_00", "ct_fixture_home_00"] as const;
    const opening = async (seed: string) => {
      await startGameViaPlayBall(page, { seed, teams, pacing: "fast" });
      const signature = await captureGameSignature(page);
      const shown = await page.getByTestId("game-seed").innerText();
      return { signature, seed: shown.replace("Game seed: ", "") };
    };
    const first = await opening("review-1");
    expect(await opening(first.seed)).toEqual(first);
    expect((await opening("review-2")).signature).not.toEqual(first.signature);
  });
});

test.describe("The last pitch, by link", () => {
  test("one link shows a card about each swing, the other takes it away", async ({ page }) => {
    await page.goto("/exhibition/new?pitchNotes=on");
    await expect(page).toHaveURL(/\/exhibition\/new$/);
    await page.goto("/");
    await startGameViaPlayBall(page, { seed: "bylink", pacing: "fast" });
    await expect(page.getByTestId("pitch-note")).toContainText(/Looked like a (strike|ball)/, {
      timeout: 30_000,
    });

    await page.goto("/exhibition/new?pitchNotes=off");
    await expect(page).toHaveURL(/\/exhibition\/new$/);
    await page.goto("/");
    await startGameViaPlayBall(page, { seed: "bylink", pacing: "fast" });
    await waitForLogLines(page, 3);
    await expect(page.getByTestId("pitch-note")).toHaveCount(0);
  });
});

test.describe("How hard each pitch was", () => {
  const SPEED = /^Last pitch: \d{2,3} mph [A-Z][a-z]+$/;

  test("Radio with field shows it next to the count at every width", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "speeds", pacing: "fast" });
    const last = page.getByTestId("bug-pitch");
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(last).toHaveText(SPEED, { timeout: 30_000 });
      await expect(last).toBeInViewport({ ratio: 1 });
      const box = (await last.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  });
});

test.describe("Saved engine sessions", () => {
  test("a game has one save, which stays deleted until the player saves again", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "one-save", pacing: "fast" });
    await waitForLogLines(page, 5);
    await openSavesModal(page);
    const saves = page.getByTestId("saves-modal").getByTestId("load-save-button");
    await expect(saves).toHaveCount(1);
    await page.getByTestId("save-game-button").click();
    await expect(saves).toHaveCount(1);

    await page
      .getByTestId("saves-modal")
      .getByRole("button", { name: /delete save/i })
      .click();
    await goAhead(page);
    await expect(saves).toHaveCount(0);
    // The game plays on behind the window, and must not bring its save back.
    const lines = page.locator("[data-log-index]");
    const played = await lines.count();
    await expect.poll(() => lines.count(), { timeout: 15_000 }).toBeGreaterThan(played + 3);
    await expect(saves).toHaveCount(0);

    await page.getByTestId("save-game-button").click();
    await expect(saves).toHaveCount(1);
  });
});

test.describe("League engine sessions", () => {
  const watch = async (page: Page, pacing: "instant" | "fast") => {
    await resetAppState(page);
    await setFixturePacing(page, pacing);
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("watch-next-game-button").click();
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
  };

  test("a watched game counts, stays finished, and its box score has the errors", async ({
    page,
  }) => {
    await watch(page, "instant");
    const id = page.url().split("/").pop()!;
    // After the last out this button takes the place of the one that leaves the game.
    const back = page
      .getByTestId("new-game-button")
      .and(page.getByRole("button", { name: "Back to schedule", exact: true }));
    await expect(back).toBeEnabled({ timeout: 75_000 });
    // Runs, hits and errors end each team's line.
    const runs = (await page.getByTestId("score-table").getByRole("row").allInnerTexts())
      .map((row) => row.trim().split(/\s+/).slice(-3))
      .filter((cells) => cells.every((cell) => /^\d+$/.test(cell)))
      .map(([run]) => run);
    expect(runs).toHaveLength(2);
    // A reload once returned a finished game to the ninth inning.
    await page.reload();
    await expect(page.getByText("Final score.")).toBeVisible({ timeout: 15_000 });
    await expect(gameScore(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Go to the schedule" }).click();
    const result = page.locator(`a[href*="${id}"]`).first();
    await expect(result).toContainText(runs.join("–"));
    await result.click();
    const lineScore = page.getByTestId("box-line-score");
    await expect(lineScore.getByRole("columnheader", { name: "Errors" })).toBeVisible();
    await expect(page.getByTestId("pitcher-results")).toBeVisible();
  });

  test("a game is kept by itself, also when the browser forgot where it was", async ({ page }) => {
    await watch(page, "fast");
    const address = page.url();
    await expect.poll(() => pitchesKept(page), { timeout: 60_000 }).toBeGreaterThan(10);
    await expect(page.getByTestId("league-game-saved")).toBeVisible();
    await expect(page.getByTestId("saves-button")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Saves", exact: true })).toHaveCount(0);

    await page.goto("/saves");
    await expect(page.getByTestId("saves-page-empty")).toBeVisible();
    await expect(page.getByTestId("load-save-button")).toHaveCount(0);
    await page.evaluate(() => {
      for (const key of Object.keys(localStorage))
        if (key.startsWith("seasonGame")) localStorage.removeItem(key);
    });
    await page.goto(address);
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    // The database may be a few pitches behind what the page had noted.
    expect(await pitchesKept(page)).toBeGreaterThan(5);
  });
});

test.describe("Games that were started in snapshot format", () => {
  // A service worker would hand out the file that a test takes away.
  test.use({ serviceWorkers: "block" });
  type Kept = {
    engineGame?: { stored: boolean };
    stateSnapshot: { state: { inning: number; score: [number, number]; pitchKey: number } };
  } | null;

  /** The game on the screen, as the page keeps it: a league game in one place, others in another. */
  const gameNow = (page: Page) =>
    page.evaluate<Kept>(`
      window.dispatchEvent(new Event("pagehide"));
      JSON.parse(
        sessionStorage.getItem("gameLeft") ??
          localStorage.getItem("seasonGameInProgress:" + localStorage.getItem("seasonGameWasLast")) ??
          "null",
      )
    `);
  const oldSaves = (page: Page) =>
    page.evaluate(async () => {
      const done = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const all = await indexedDB.databases();
      const { name } = all.find((db) => /^rxdb-dexie-ballgame--\d+--saves$/.test(db.name ?? ""))!;
      const db = await done(indexedDB.open(name!));
      const docs = await done(db.transaction("docs").objectStore("docs").getAll());
      db.close();
      return docs
        .filter((doc) => !Number(doc._deleted))
        .map((doc) => ({
          id: doc.id,
          name: doc.name,
          revision: doc._rev,
          updatedAt: doc.updatedAt,
          progress: doc.progressIdx,
          score: doc.scoreSnapshot,
          inning: doc.inningSnapshot,
        }));
    });

  const LEGACY_FIXTURE_NAME = "E2E inning eight legacy fixture";

  const rowFor = (page: Page, name: string) =>
    page.getByTestId("saves-list-item").filter({ hasText: name });

  const seedRecentSave = async (page: Page) => {
    await importTeamsFixture(page, "pr-regression-teams.json");
    const updated = await page.evaluate(() => Date.now());
    return seedSaveFixture(page, "pr-regression-inning8-save.json", ({ header }) => {
      header["name"] = LEGACY_FIXTURE_NAME;
      header["updatedAt"] = updated;
    });
  };

  /** An old save of the eighth inning, with 3 to 4 on the scoreboard. */
  const expectSavedGameGoesOn = async (page: Page) => {
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    // The previous game stays visible until the selected session finishes loading.
    await expect
      .poll(async () => (await gameNow(page))?.stateSnapshot.state.inning)
      .toBeGreaterThanOrEqual(8);
    const { engineGame, stateSnapshot } = (await gameNow(page))!;
    expect(engineGame).toBeDefined();
    const { score } = stateSnapshot.state;
    expect(score[0]).toBeGreaterThanOrEqual(3);
    expect(score[1]).toBeGreaterThanOrEqual(4);
    await waitForLogLines(page, 3);
  };

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("speed", "1200"));
    await resetAppState(page);
  });

  test("a locally stored old save goes on here, and stays one save", async ({ page }) => {
    await importTeamsFixture(page, "pr-regression-teams.json");
    const saveName = await seedSaveFixture(
      page,
      "pr-regression-inning8-save.json",
      ({ header }) => {
        header["name"] = "E2E inning eight legacy fixture";
      },
    );
    await startGameViaPlayBall(page, { seed: "before-import" });
    await loadLocalSaveByName(page, saveName);
    await expectSavedGameGoesOn(page);

    await page.goto("/saves");
    await expect(page.getByText(LEGACY_FIXTURE_NAME)).toHaveCount(1);
  });

  test("a save moves by itself when the app was updated", async ({ page }) => {
    const name = await seedRecentSave(page);
    await page.goto("/saves");
    await expect(rowFor(page, name)).toBeVisible();
    expect(await oldSaves(page)).toHaveLength(1);

    // A freshly saved game may still be open in another tab. Only idle games move at startup.
    await page.clock.setSystemTime((await page.evaluate(() => Date.now())) + 60 * 60 * 1000);
    await page.reload();
    await expect.poll(() => oldSaves(page), { timeout: 15_000 }).toHaveLength(0);
    await page.reload();
    const row = page.getByTestId("saves-list-item").filter({ hasText: LEGACY_FIXTURE_NAME });
    await expect(row).toHaveCount(1);
    await row.getByTestId("load-save-button").click();
    await expectSavedGameGoesOn(page);
  });

  test("an interrupted physics download leaves a legacy save intact through an online reload", async ({
    page,
  }) => {
    const name = await seedRecentSave(page);
    const physics = /\/assets\/physics\/rapier-[\w-]+\.js$/;
    let interrupted = false;
    await page.route(physics, (route) => {
      interrupted = true;
      return route.abort("connectionreset");
    });
    await page.goto("/saves");
    const row = rowFor(page, name);
    await expect(row).toBeVisible();
    const before = await oldSaves(page);
    expect(before).toHaveLength(1);
    await row.getByTestId("load-save-button").click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "The game couldn’t start. Your progress is unchanged." }),
    ).toBeVisible({ timeout: 15_000 });
    expect(interrupted).toBe(true);
    await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeEnabled();
    await expect(page.locator("[data-engine]")).toHaveCount(0);
    expect(await oldSaves(page)).toEqual(before);

    await page.goto("/saves");
    await page.unroute(physics);
    await page.reload();
    expect(await oldSaves(page)).toEqual(before);
    await expect(rowFor(page, name)).toHaveCount(1);
    await rowFor(page, name).getByTestId("load-save-button").click();
    await expectSavedGameGoesOn(page);
    await expect(page.locator('[data-engine="new"]')).toHaveCount(1);
    await page.goto("/saves");
    await expect(
      page.getByTestId("saves-list-item").filter({ hasText: LEGACY_FIXTURE_NAME }),
    ).toHaveCount(1);
  });

  test("a league game goes on from the pitch where it was left", async ({ page }) => {
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("watch-next-game-button").click();
    await expect.poll(() => pitchesKept(page), { timeout: 40_000 }).toBeGreaterThan(5);
    const address = page.url();
    const id = address.split("/").pop()!;
    await page.goto("/saves");
    // Seed the pre-migration note after leaving the game so the final autosave cannot
    // overwrite it. A chosen snapshot takes priority over an existing engine checkpoint.
    const left = await page.evaluate((gameId) => {
      const key = "seasonGameInProgress:" + gameId;
      const { seed, setup, stateSnapshot } = JSON.parse(localStorage.getItem(key)!);
      localStorage.setItem(
        key,
        JSON.stringify({ seed, setup, stateSnapshot, chosen: true, updated: Date.now() }),
      );
      return stateSnapshot.state.pitchKey as number;
    }, id);
    expect(left).toBeGreaterThan(5);
    await page.goto(address);
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => !!(await gameNow(page))?.engineGame).toBe(true);
    expect(await pitchesKept(page, id)).toBeGreaterThanOrEqual(left);
    await dismissUnseenPitch(page);
    await waitForLogLines(page, 3);
  });
});
