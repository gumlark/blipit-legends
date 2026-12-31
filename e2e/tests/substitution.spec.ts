/**
 * Manager Substitution — E2E tests for in-game roster substitutions.
 *
 * Covers:
 * 1. Substitution button appears in manager mode when a game is in progress
 * 2. Clicking the button opens the substitution panel
 * 3. Substitution panel shows batter and pitcher sections
 * 4. Panel can be closed without making a change
 * 5. A pinch runner takes over the base, the lineup slot and nothing else
 * 6. On every screen size all controls can be reached while a decision waits, and then the stats
 */
import { expect, type Page, test } from "@playwright/test";

import {
  canReach,
  loadFixture,
  openClassicPanel,
  pauseGame,
  playbackButton,
  resetAppState,
  resumeGame,
  setFixturePacing,
  startGameViaPlayBall,
  waitForLogLines,
} from "../utils/helpers";

test.describe("Manager Substitution Panel", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("substitution button is visible when manager mode is active during a game", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "sub1", managedTeam: "0", pacing: "fast" });
    await waitForLogLines(page, 2);
    await openClassicPanel(page);
    await expect(page.getByRole("button", { name: /substitution/i })).toBeVisible({
      timeout: 10_000,
    });
  });

  test("clicking substitution button opens the substitution panel", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "sub2", managedTeam: "0", pacing: "fast" });
    await waitForLogLines(page, 2);
    await openClassicPanel(page);
    const subBtn = page.getByRole("button", { name: /substitution/i });
    await expect(subBtn).toBeVisible({ timeout: 10_000 });
    await subBtn.click();
    await expect(page.getByTestId("substitution-panel")).toBeVisible({ timeout: 5_000 });
  });

  test("substitution panel shows Batter Substitution and Pitching Change sections", async ({
    page,
  }) => {
    await startGameViaPlayBall(page, { seed: "sub3", managedTeam: "0", pacing: "fast" });
    await waitForLogLines(page, 2);
    await openClassicPanel(page);
    const subBtn = page.getByRole("button", { name: /substitution/i });
    await expect(subBtn).toBeVisible({ timeout: 10_000 });
    await subBtn.click();
    const panel = page.getByTestId("substitution-panel");
    await expect(panel).toBeVisible({ timeout: 5_000 });
    await expect(panel.getByText(/Batter Substitution/i)).toBeVisible();
    await expect(panel.getByText(/Pitching Change/i)).toBeVisible();
  });

  test("substitution panel can be closed with the close button", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "sub4", managedTeam: "0", pacing: "fast" });
    await waitForLogLines(page, 2);
    await openClassicPanel(page);
    const subBtn = page.getByRole("button", { name: /substitution/i });
    await expect(subBtn).toBeVisible({ timeout: 10_000 });
    await subBtn.click();
    const panel = page.getByTestId("substitution-panel");
    await expect(panel).toBeVisible({ timeout: 5_000 });
    await panel.getByRole("button", { name: /close/i }).click();
    await expect(panel).not.toBeVisible({ timeout: 3_000 });
  });

  test("a pinch runner takes over the base and the lineup slot", async ({ page }) => {
    // The save waits on a pinch-hitter decision with A. Torres on second.
    await setFixturePacing(page, "fast");
    await loadFixture(
      page,
      "pending-decision-pinch-hitter.json",
      "pending-decision-pinch-hitter-teams.json",
    );
    const question = page.getByTestId("manager-decision-panel");
    await expect(question).toBeVisible({ timeout: 15_000 });
    // Keep the original choice pending while a slow runner navigates the roster.
    await pauseGame(page);
    await expect(question).toContainText("timer paused");
    await openClassicPanel(page);
    const button = page.getByRole("button", { name: /^substitution$/i });
    await button.click();
    const runner = page.getByLabel("Runner to replace");
    await expect(runner.locator("option")).toHaveText([/2nd: A\. Torres/]);
    await page.getByLabel("Bench player to run").selectOption({ label: "K. Patel (DH), speed 0" });
    await page.getByRole("button", { name: "Send In to Run" }).click();

    // Let the change play out before checking the still-pending hitter decision.
    await expect(page.getByTestId("substitution-panel")).toBeHidden();
    if (await page.getByLabel("Close manager").isVisible())
      await page.getByLabel("Close manager").click();
    await resumeGame(page);
    const candidates = page.getByLabel("Select pinch hitter").locator("option");
    await expect(candidates).toHaveText([/J\. Lee/], { timeout: 30_000 });
    await pauseGame(page);
    await openClassicPanel(page);
    await button.click();
    await expect(runner.locator("option")).toHaveText([/2nd: K\. Patel/]);
    await expect(
      page.getByLabel("Bench player to run").locator("option", { hasText: "A. Torres" }),
    ).toHaveCount(0);
  });

  // A slow WebKit resize used to exhaust one shared deadline at different controls.
  // Keep consecutive resizes within each group and start from the same paused decision.
  const pausedDecision = async (page: Page) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await loadFixture(
      page,
      "pending-decision-pinch-hitter.json",
      "pending-decision-pinch-hitter-teams.json",
    );
    const decision = page.getByTestId("manager-decision-panel");
    await expect(decision).toBeVisible({ timeout: 15_000 });
    // Pause before the ten-second decision expires.
    await playbackButton(page).click();
    await expect(decision).toContainText("timer paused");
    const panel = page.getByTestId("substitution-panel");
    const stats = page.getByTestId("log-panel");
    const scoreboard = page.getByTestId("broadcast-scorebug");
    return { decision, panel, stats, scoreboard };
  };

  for (const [group, sizes] of [
    [
      "portrait phones",
      [
        [390, 664],
        [375, 553],
        [320, 568],
        [390, 844],
      ],
    ],
    [
      "landscape phones",
      [
        [640, 360],
        [852, 393],
        [915, 412],
        [932, 430],
      ],
    ],
    [
      "tablets and low windows",
      [
        [1000, 600],
        [1000, 700],
        [769, 761],
        [1023, 768],
        [820, 1180],
      ],
    ],
  ] as const) {
    test(
      `controls and stats can be reached on ${group}`,
      { tag: group === "tablets and low windows" ? "@desktop-only" : [] },
      async ({ page }) => {
        test.setTimeout(150_000);
        const { decision, panel, stats, scoreboard } = await pausedDecision(page);
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height });
          const cut = await scoreboard.evaluate((el) => el.scrollHeight - el.clientHeight);
          expect(cut, `scoreboard at ${width}x${height}`).toBeLessThanOrEqual(1);
          if (width > 768) {
            const shown = await stats.evaluate((el) => el.clientHeight);
            expect(shown, `height of the stats at ${width}x${height}`).toBeGreaterThan(200);
          }
          // A phone shows the two sheets in turn. Exercise each one when it is on top.
          for (const sheet of [decision, panel]) {
            if (sheet === panel) {
              await openClassicPanel(page);
              await page.getByRole("button", { name: /^substitution$/i }).click();
            }
            await expect(sheet).toBeVisible();
            // Measure the paused sheet in one browser round trip at each size.
            const controls = sheet.locator("select, button");
            const targets = await controls.evaluateAll((elements) =>
              elements.map((el) => {
                const { width, height } = el.getBoundingClientRect();
                return { name: el.getAttribute("aria-label") ?? el.textContent, width, height };
              }),
            );
            expect(targets.length).toBeGreaterThan(0);
            for (const [index, target] of targets.entries()) {
              const label = `${target.name} at ${width}x${height}`;
              if (width <= 768) {
                expect(target.width, `width of ${label}`).toBeGreaterThanOrEqual(44);
                expect(target.height, `height of ${label}`).toBeGreaterThanOrEqual(44);
              }
              expect(await canReach(controls.nth(index)), label).toBe(true);
            }
          }
          await page.getByLabel("Close manager").click();
          await expect(panel).toBeHidden();
        }
      },
    );
  }

  test("the last stats control remains reachable after a decision in low windows", async ({
    page,
  }) => {
    const { decision, stats } = await pausedDecision(page);
    // On low windows nothing of the stats is cut off: the page scrolls to them instead.
    await decision.getByRole("button", { name: "Skip" }).click();
    await expect(decision).toBeHidden();
    for (const [width, height] of [
      [780, 360],
      [915, 412],
      [1000, 600],
      [1000, 700],
    ]) {
      await page.setViewportSize({ width, height });
      const hidden = await stats.evaluate((el) => el.scrollHeight - el.clientHeight);
      expect(hidden, `stats at ${width}x${height}`).toBeLessThanOrEqual(1);
      const last = stats.getByRole("button", { name: "Show every pitch" });
      // WebKit can finish resizing the page after the first scroll and hit test.
      await expect
        .poll(() => canReach(last), { message: `play-by-play at ${width}x${height}` })
        .toBe(true);
      await last.click({ trial: true, timeout: 3_000 });
    }
  });
});
