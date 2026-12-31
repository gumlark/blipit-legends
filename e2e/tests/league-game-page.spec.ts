import { expect, type Page, test } from "@playwright/test";

import {
  createMixedManagedSeason,
  gameScore,
  openClassicPanel,
  pitchesKept,
  resetAppState,
  seedSaveData,
  setFixturePacing,
} from "../utils/helpers";
import { pageTest } from "../utils/helpers.pages";
import { answerQuestion } from "../utils/helpers.questions";

const dropKeptGames = (page: Page) =>
  page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("seasonGameInProgress:")) localStorage.removeItem(key);
    }
  });

const openNextGame = async (page: Page, button: "play" | "watch") => {
  await page.getByTestId("simulate-day-button").click();
  await page.getByTestId(`${button}-next-game-button`).click();
  await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/game\/league\/[^/]+$/);
};

/** Each league game has its own address, which leads back to its schedule. */
test.describe("League game page", { tag: "@league" }, () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
  });

  test("a managed game keeps its address and Manager Mode over a reload", async ({ page }) => {
    await openNextGame(page, "play");
    const address = page.url();
    const managerMode = page.getByTestId("manager-mode-toggle");
    await openClassicPanel(page);
    await expect(managerMode).toBeChecked();
    await expect.poll(() => pitchesKept(page), { timeout: 30_000 }).toBeGreaterThan(0);

    await page.reload();

    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(address);
    await openClassicPanel(page);
    await expect(managerMode).toBeChecked();
    // Continued, not started again: a fresh start is kept at pitch 0.
    expect(await pitchesKept(page)).toBeGreaterThan(0);
  });

  test(
    "Leagues stays in the header, also on the narrowest phone",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await openNextGame(page, "watch");
      const leagues = page.getByTestId("header-leagues");
      await expect(leagues).toBeInViewport({ ratio: 1 });
      const { height } = page.viewportSize()!;
      await page.setViewportSize({ width: 320, height });
      await expect(leagues).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId("header-more")).toBeInViewport({ ratio: 1 });

      await leagues.click();
      await expect(page).toHaveURL(/\/leagues$/);
      await expect(page.getByTestId("leagues-hub")).toContainText("Harbor Summer");
    },
  );

  test("only the player's own team can be managed", { tag: "@desktop-only" }, async ({ page }) => {
    const own = await page.getByText("Your team:").locator("strong").innerText();
    await openNextGame(page, "play");
    const team = page.getByTestId("managed-team-name");
    const expectOwnTeam = async () => {
      await openClassicPanel(page);
      await expect(team).toHaveText(own);
      await expect(page.getByRole("combobox", { name: "Team" })).toHaveCount(0);
      await page.getByRole("button", { name: "Substitution", exact: true }).click();
      await expect(page.getByTestId("substitution-panel")).toContainText(`${own} Substitutions`);
      await page.getByLabel("Close substitution panel").click();
    };
    await expectOwnTeam();
    await page.getByTestId("manager-mode-toggle").uncheck();
    await page.getByTestId("manager-mode-toggle").check();
    await expectOwnTeam();

    // A game left on an older version, where the other team could be picked.
    await expect.poll(() => pitchesKept(page), { timeout: 30_000 }).toBeGreaterThan(0);
    const address = page.url();
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("season-schedule")).toBeVisible();
    await page.evaluate(() => {
      const key = `seasonGameInProgress:${localStorage.getItem("seasonGameWasLast")}`;
      const kept = JSON.parse(localStorage.getItem(key)!);
      kept.setup.managedTeam = 1 - kept.setup.managedTeam;
      localStorage.setItem(key, JSON.stringify(kept));
      localStorage.setItem("managedTeam", String(kept.setup.managedTeam));
    });
    await page.goto(address);
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await expectOwnTeam();
  });

  test("leaving leads to the schedule, and the game continues from there", async ({ page }) => {
    await openNextGame(page, "watch");
    const address = page.url();
    await expect.poll(() => pitchesKept(page), { timeout: 60_000 }).toBeGreaterThan(5);
    await expect(page.getByTestId("back-to-home-button")).toHaveText("← Schedule");
    await page.getByTestId("back-to-home-button").click();
    await expect(page.getByTestId("season-schedule")).toBeVisible();

    await page.getByTestId(`watch-game-${address.split("/").pop()}`).click();
    await expect(page).toHaveURL(address);
    await expect(gameScore(page)).toBeVisible();
    expect(await pitchesKept(page)).toBeGreaterThan(5);

    // The plain game address brings the last game back too, at its own address.
    await page.goto("/game");
    await expect(page).toHaveURL(address);
    await expect(gameScore(page)).toBeVisible();
  });

  test(
    "two games that were left both go on where they were",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await page.goto(`${page.url()}/schedule`);
      // Two independent six-pitch checkpoints, including a possible manager decision.
      test.setTimeout(165_000);
      const playButton = page.locator('[data-testid^="play-game-"]');
      await expect(playButton).toHaveCount(1);
      const managed = (await playButton.getAttribute("data-testid"))!.slice("play-game-".length);
      const watched = await page
        .locator('[data-testid^="watch-game-"]')
        .evaluateAll(
          (buttons, own) =>
            buttons
              .map((b) => b.getAttribute("data-testid")!.slice("watch-game-".length))
              .find((id) => id !== own)!,
          managed,
        );
      const playUntilLeft = async (button: string, id: string, leave: () => Promise<unknown>) => {
        await page.getByTestId(`${button}-game-${id}`).click();
        await expect.poll(() => pitchesKept(page, id), { timeout: 60_000 }).toBeGreaterThan(5);
        await leave();
        await expect(page.getByTestId(`${button}-game-${id}`)).toContainText("Continue");
        return pitchesKept(page, id);
      };

      const backButton = () => page.goBack();
      const scheduleButton = () => page.getByTestId("back-to-home-button").click();
      const managedAt = await playUntilLeft("play", managed, backButton);
      const watchedAt = await playUntilLeft("watch", watched, scheduleButton);
      await page.reload();
      await expect(page.getByTestId(`play-game-${managed}`)).toHaveText("Continue");
      expect(await pitchesKept(page, managed)).toBe(managedAt);
      expect(await pitchesKept(page, watched)).toBe(watchedAt);

      await page.getByTestId(`play-game-${managed}`).click();
      await expect(gameScore(page)).toBeVisible();
      await openClassicPanel(page);
      await expect(page.getByTestId("manager-mode-toggle")).toBeChecked();
      expect(await pitchesKept(page, managed)).toBeGreaterThanOrEqual(managedAt);
    },
  );

  test(
    "the season page continues a left game, and asks before simulating it",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await openNextGame(page, "play");
      await expect.poll(() => pitchesKept(page), { timeout: 60_000 }).toBeGreaterThan(5);
      const left = await pitchesKept(page);
      await page.getByTestId("back-to-home-button").click();
      await page.getByRole("button", { name: "Back to season" }).click();
      // Without pressing anything first.
      await expect(page.getByTestId("next-game-ready-msg")).toContainText("waits in inning");
      await expect(page.getByTestId("play-next-game-button")).toContainText("Continue");

      const checkpoint = await pitchesKept(page);
      expect(checkpoint).toBeGreaterThanOrEqual(left);
      const simulate = page.getByTestId("auto-sim-next-game-button");
      const restart = page.getByRole("alertdialog", { name: "Restart unfinished game?" });
      const cancel = restart.getByRole("button", { name: "Cancel", exact: true });
      await expect(simulate).toBeEnabled();
      await simulate.press("Enter");
      await expect(restart).toHaveAccessibleDescription(/from the start/i);
      await expect(cancel).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(restart.getByRole("button", { name: "Restart and simulate" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(simulate).toBeFocused();
      expect(await pitchesKept(page)).toBe(checkpoint);

      // Accepting the week does not also consent to losing a game already in progress.
      const week = page.getByTestId("play-week-button");
      await week.press("Enter");
      await answerQuestion(page, "Play a week?", "Play a week");
      await expect(restart).toHaveAccessibleDescription(/from the start/i);
      await expect(cancel).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(week).toBeFocused();
      await expect(page.getByTestId("skip-ahead-progress")).toBeHidden();
      await expect(page.getByTestId("play-next-game-button")).toContainText("Continue");
      expect(await pitchesKept(page)).toBe(checkpoint);
      await page.getByTestId("play-next-game-button").click();
      await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
      expect(await pitchesKept(page)).toBeGreaterThanOrEqual(left);
    },
  );

  test("an address alone never starts a game, nor plays a finished one again", async ({ page }) => {
    await page.goto(`${page.url()}/schedule`);
    const watchButton = page.locator('[data-testid^="watch-game-"]').first();
    const id = (await watchButton.getAttribute("data-testid"))!.slice("watch-game-".length);
    const address = `/game/league/${id}`;

    await page.goto(address);
    const notice = page.getByTestId("league-game-notice");
    await expect(notice).toContainText("This game hasn't been played yet.");
    await expect(gameScore(page)).toHaveCount(0);

    await notice.getByRole("button", { name: "← Schedule" }).click();
    await page.getByRole("button", { name: /back/i }).first().click();
    await page.getByTestId("simulate-day-button").click();
    await page.getByTestId("auto-sim-next-game-button").click();
    await expect(page.getByText("Day 2 / 14")).toBeVisible({ timeout: 30_000 });

    await page.goto(address);
    await expect(notice).toContainText("Final score.");
    await expect(gameScore(page)).toHaveCount(0);
    await notice.getByRole("button", { name: "Go to the schedule" }).click();
    await expect(page.getByTestId("season-schedule")).toBeVisible();
    // The season has advanced to day two. The button should still reveal day one's result.
    await expect(page.getByLabel("Schedule day", { exact: true })).toHaveValue("1");
    await expect(page.getByTestId(`game-row-${id}`)).toBeVisible();
  });

  test("a finished game stays finished when the page is reloaded", async ({ page }) => {
    await setFixturePacing(page, "instant");
    await page.evaluate(() => localStorage.setItem("_e2eNoInningPause", "1"));
    await openNextGame(page, "watch");
    await expect(page.getByTestId("bug-final")).toBeVisible({ timeout: 90_000 });
    // Runs, hits and errors end each team's line.
    const runs = (await page.getByTestId("score-table").getByRole("row").allInnerTexts())
      .map((row) => row.trim().split(/\s+/).slice(-3))
      .filter((cells) => cells.every((cell) => /^\d+$/.test(cell)))
      .map(([run]) => run);
    expect(runs).toHaveLength(2);
    // Regression check for a reload that returned a finished game to the ninth inning.
    // Until then the button says "Saving…". That the last out is stored without a wait is checked
    // in useNewGameKeeper.test.tsx.
    await expect(page.getByRole("button", { name: "Back to schedule" }).first()).toBeEnabled();
    await page.reload();

    await expect(page.getByText("Final score.")).toBeVisible({ timeout: 15_000 });
    await expect(gameScore(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Go to the schedule" }).click();
    const results = page.getByRole("link", { name: /Open the box score/ });
    await expect(results.filter({ hasText: runs.join("–") })).not.toHaveCount(0);
  });

  test(
    "a tapped manager notification goes to the tab with the game",
    { tag: "@desktop-only" },
    async ({ page, context, browserName }) => {
      test.skip(browserName !== "chromium", "Only Chromium lets a test reach the service worker.");
      await openNextGame(page, "play");
      // A browser tells the worker the address a tab was loaded at, not the one it moved on to.
      await page.reload();
      await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
      const otherTab = await context.newPage();
      await otherTab.goto("/leagues");
      await otherTab.evaluate(() => navigator.serviceWorker.ready);

      const received = (tab: Page) =>
        tab.evaluate(() => (window as unknown as { taps: string[] }).taps);
      for (const tab of [page, otherTab]) {
        await tab.evaluate(() => {
          const taps: string[] = [];
          Object.assign(window, { taps });
          navigator.serviceWorker.addEventListener("message", ({ data }) => {
            if (data?.type === "NOTIFICATION_ACTION") taps.push(data.action);
          });
          navigator.serviceWorker.startMessages();
        });
      }

      // Headless browsers show no notifications, so the worker is told of a tap directly.
      const [worker] = context.serviceWorkers();
      await worker.evaluate(() => {
        const tap = Object.assign(new Event("notificationclick"), {
          action: "",
          notification: { tag: "manager-decision", close: () => {} },
          waitUntil: () => {},
        });
        self.dispatchEvent(tap);
      });

      await expect.poll(() => received(page)).toEqual(["focus"]);
      expect(await received(otherTab)).toEqual([]);
    },
  );

  pageTest("a season keeps the name it was given, and can be renamed", async ({ page }) => {
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toContainText("Harbor Summer");
    await page.getByTestId("rename-season-button").click();
    await page.getByTestId("season-name-input").fill("Harbor Autumn");
    await page.getByTestId("season-name-input").press("Enter");
    await expect(heading).toContainText("Harbor Autumn");
    await page.reload();
    await expect(heading).toContainText("Harbor Autumn");
  });
});

/** Preserve the actual teams, game id, manager choice and lineup from the live schedule.
 * Earlier versions wrote this snapshot as a user-visible save, without an engine checkpoint. */
const seedLeagueSave = async (page: Page, extraPitches = 0) => {
  await expect.poll(() => pitchesKept(page), { timeout: 60_000 }).toBeGreaterThan(5);
  const address = page.url();
  const id = address.split("/").pop()!;
  if (!extraPitches) await page.goto("/leagues");
  const header = await page.evaluate((gameId) => {
    const raw = localStorage.getItem("seasonGameInProgress:" + gameId);
    if (!raw) throw new Error("The league game has no progress to save");
    const { seed, setup, stateSnapshot } = JSON.parse(raw);
    const { state } = stateSnapshot;
    if (setup.seasonGameId !== gameId || !state.pitchKey)
      throw new Error("Expected the current league game");
    return {
      id: "legacy-league",
      name: "Earlier league game",
      seed,
      // The old Save dialog put the season id only in the snapshot, never in setup.
      setup: {
        strategy: setup.strategy,
        managedTeam: setup.managedTeam,
        managerMode: setup.managerMode,
        homeTeam: setup.homeTeam,
        awayTeam: setup.awayTeam,
        decisionValues: setup.decisionValues,
      },
      stateSnapshot: {
        state: { ...state, gameInstanceId: gameId },
        rngState: stateSnapshot.rngState,
      },
      homeTeamId: setup.homeTeam,
      awayTeamId: setup.awayTeam,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      schemaVersion: 1,
      progressIdx: state.pitchKey,
      inningSnapshot: { inning: state.inning, atBat: state.atBat },
      scoreSnapshot: { away: state.score[0], home: state.score[1] },
    };
  }, id);
  const savedAt = Number(header.progressIdx);
  if (extraPitches) {
    await expect
      .poll(() => pitchesKept(page, id), { timeout: 45_000 })
      .toBeGreaterThanOrEqual(savedAt + extraPitches);
    await page.goto("/leagues");
  }
  const name = await seedSaveData(page, { header, events: [] });
  return { address, id, name, savedAt };
};

test.describe("Snapshot saves of league games", { tag: "@league" }, () => {
  test.use({ serviceWorkers: "block" });
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await setFixturePacing(page, "fast");
    await createMixedManagedSeason(page, { name: "Harbor Summer" });
  });

  test(
    "a save of a league game that is over stays a copy over a reload",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await openNextGame(page, "watch");
      const { name } = await seedLeagueSave(page);
      await page.getByTestId("abandon-season-button").click();
      await page.getByTestId("confirm-abandon-season").click();
      await expect(page.getByTestId("abandon-season-button")).toHaveCount(0);

      await page.goto("/saves");
      const row = page.getByTestId("saves-list-item").filter({ hasText: name });
      await expect(row.getByTestId("slot-league")).toHaveText("League game");
      await row.getByTestId("load-save-button").click();

      const note = page.getByText("Copy of a league game");
      await expect(note).toBeVisible();
      await expect(gameScore(page)).toBeVisible();
      await page.reload();
      await expect(gameScore(page)).toBeVisible();
      await expect(note).toBeVisible();
    },
  );

  test(
    "an earlier save replaces a later checkpoint only on request",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await openNextGame(page, "watch");
      const { address, id, name, savedAt } = await seedLeagueSave(page, 4);
      await setFixturePacing(page, "realistic");
      await page.goto("/saves");
      const load = page
        .getByTestId("saves-list-item")
        .filter({ hasText: name })
        .getByTestId("load-save-button");
      await expect(load).toBeVisible();
      const later = await pitchesKept(page, id);
      expect(later).toBeGreaterThan(savedAt);

      await load.click();
      const question = page.getByRole("alertdialog", { name: "Load an earlier save?" });
      await expect(question).toHaveAccessibleDescription(
        new RegExp(`after ${later} pitches.*after ${savedAt} pitches`),
      );
      await expect(question.getByRole("button", { name: "Cancel" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(page).toHaveURL(/\/saves$/);
      await expect(load).toBeVisible();
      expect(await pitchesKept(page, id)).toBe(later);

      await load.click();
      await answerQuestion(page, "Load an earlier save?", "Load earlier save");
      await expect(page).toHaveURL(address);
      await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
      const resumed = await pitchesKept(page, id);
      expect(resumed).toBeGreaterThanOrEqual(savedAt);
      expect(resumed).toBeLessThan(later);
    },
  );

  test("a league game loaded from Saves goes on as the league game", async ({ page }) => {
    await openNextGame(page, "play");
    const { address, name } = await seedLeagueSave(page);
    await page.goto("/saves");
    // The saved snapshot explicitly takes priority over a newer engine checkpoint.
    await dropKeptGames(page);
    await page
      .getByTestId("saves-list-item")
      .filter({ hasText: name })
      .getByTestId("load-save-button")
      .click();

    await expect(page).toHaveURL(address);
    await expect(gameScore(page)).toBeVisible({ timeout: 15_000 });
    await openClassicPanel(page);
    await expect(page.getByTestId("manager-mode-toggle")).toBeChecked();
    await expect(page.getByTestId("back-to-home-button")).toHaveText("← Schedule");
    expect(await pitchesKept(page)).toBeGreaterThan(5);
  });
});
