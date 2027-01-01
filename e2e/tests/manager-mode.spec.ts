import { expect, type Locator, test } from "@playwright/test";

import type { Question } from "../utils/decisionMoments";
import {
  canReach,
  importDecision,
  type LoadDecisionOptions,
  loadFixture,
  openClassicPanel,
  playbackButton,
  resetAppState,
  setFixturePacing,
  startGameViaPlayBall,
} from "../utils/helpers";

test.describe("Manager Mode", () => {
  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("Manager Mode turns on, picks a strategy and opens the bench", async ({ page }) => {
    await startGameViaPlayBall(page, { seed: "manager2" });
    await openClassicPanel(page);
    const toggle = page.getByTestId("manager-mode-toggle");
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await toggle.check();
    await expect(toggle).toBeChecked();

    // The strategy in use, with what it does, and a list that says it for every other one.
    const strategy = page.getByTestId("strategy-button");
    await expect(strategy).toHaveText(/Balanced/, { timeout: 5_000 });
    await expect(strategy).toHaveAccessibleDescription(/\w+ \w+/);
    await strategy.click();
    await page.getByRole("button", { name: /^Contact \w+ \w+/ }).click();
    await expect(strategy).toHaveText(/Contact/);

    await page.getByRole("button", { name: /substitution/i }).click();
    const bench = page.getByTestId("substitution-panel");
    await expect(bench.getByText(/Batter Substitution/i)).toBeVisible();
    await expect(bench.getByText(/Pitching Change/i)).toBeVisible();
    await bench.getByRole("button", { name: /close/i }).click();
    await expect(bench).toBeHidden();

    // Closing Decision Tuning after turning the phone lets the game go on.
    await page.setViewportSize({ width: 390, height: 844 });
    const tuning = page.getByRole("button", { name: /Decision Tuning/ });
    if (!(await tuning.isVisible())) await openClassicPanel(page);
    await tuning.click();
    const pause = playbackButton(page);
    await expect(pause).toHaveAttribute("aria-label", "Resume");
    await page.setViewportSize({ width: 844, height: 390 });
    await page.keyboard.press("Escape");
    await expect(pause).toHaveAttribute("aria-label", "Pause");
  });

  const secondsLeft = (panel: Locator) =>
    panel.getByRole("progressbar", { includeHidden: true }).getAttribute("aria-valuenow");

  test("a waiting decision is skipped in the end, never while it is paused or covered", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await importDecision(page, "3-0 count");
    const panel = page.getByTestId("manager-decision-panel");
    await expect(panel).toContainText("auto-skip", { timeout: 10_000 });
    // From here on time passes only where the test says so, however slow the machine is.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    const waits = async () => {
      await expect(panel).toContainText("timer paused");
      const left = await secondsLeft(panel);
      await page.clock.runFor(12_000);
      expect(await secondsLeft(panel)).toBe(left);
    };
    const goesOn = async () => {
      // Closing a sheet takes the page a moment of its own time.
      await expect(async () => {
        await page.clock.runFor(50);
        await expect(panel).toContainText("auto-skip", { timeout: 250 });
      }).toPass();
      await expect(panel).toBeVisible();
    };

    await test.step("paused", async () => {
      await playbackButton(page).click();
      await waits();
      await playbackButton(page).click();
      await goesOn();
    });

    await test.step("behind Decision Tuning", async () => {
      await openClassicPanel(page);
      await page.getByRole("button", { name: /Decision Tuning/ }).click();
      await waits();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("manager-decision-tuning-panel")).toBeHidden();
      const close = page.getByLabel("Close manager");
      if (await close.isVisible()) await close.click();
      await goesOn();
    });

    for (const [name, opener] of [
      ["the help page", /How to play/],
      ["the navigation menu", /^More pages and settings$/],
    ] as const)
      await test.step(`behind ${name}`, async () => {
        await page.getByRole("button", { name: opener }).first().click();
        await waits();
        await page.keyboard.press("Escape");
        await goesOn();
      });

    await test.step("behind Decision Tuning while the phone is turned", async () => {
      await page.setViewportSize({ width: 844, height: 390 });
      const skip = panel.getByRole("button", { name: "Skip" });
      await expect(skip).toBeInViewport({ ratio: 0.99 });
      await skip.click({ trial: true });
      // The shared phone dock has room for one sheet, even in short landscape.
      await openClassicPanel(page);
      await page.getByRole("button", { name: /Decision Tuning/ }).click();
      await expect(panel).toContainText("timer paused");
      await page.setViewportSize({ width: 390, height: 844 });
      await waits();
      await page.getByLabel("Close manager").click();
      await expect(skip).toBeInViewport({ ratio: 0.99 });
      await skip.click({ trial: true });
      await goesOn();
    });

    await page.clock.runFor(12_000);
    await expect(panel).toBeHidden();
  });

  test(
    "the next decision comes into view under an open panel",
    { tag: "@desktop-only" },
    async ({ page }) => {
      test.setTimeout(165_000);
      await page.setViewportSize({ width: 1280, height: 650 });
      await setFixturePacing(page, "fast");
      await importDecision(page, "3-0 count");
      const panel = page.getByTestId("manager-decision-panel");
      await expect(panel).toBeVisible({ timeout: 10_000 });
      await openClassicPanel(page);
      await page.getByRole("button", { name: /Decision Tuning/ }).click();
      await page.getByRole("button", { name: /Substitution/ }).click();
      // A roster change deliberately holds play. Leave only Decision Tuning open.
      await page.getByLabel("Close substitution panel").click();
      await expect(page.getByTestId("substitution-panel")).toHaveCount(0);
      for (const [width, height] of [
        [1280, 650],
        [1000, 700],
      ])
        await test.step(`${width}x${height}`, async () => {
          await page.setViewportSize({ width, height });
          await expect(page.getByTestId("manager-decision-tuning-panel")).toBeVisible();
          await panel.getByRole("button", { name: "Skip" }).click();
          await expect(panel).toBeHidden();
          await page.getByRole("main").evaluate((main) => {
            main.scrollTo(0, 0);
            window.scrollTo(0, 0);
          });
          // The game goes on by itself; the next question must be in plain sight.
          await expect(panel).toBeVisible({ timeout: 60_000 });
          await expect(panel).toBeInViewport({ ratio: 0.99 });
          await expect(panel).toContainText("auto-skip");
        });
    },
  );

  /** Phones upright and sideways, some with the browser's bars showing. */
  const PHONES = [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 664],
    [568, 320],
    [667, 375],
    [780, 360],
    [812, 375],
    [844, 340],
    [852, 393],
  ] as const;

  /** The tallest panel there is: long names, and a tired batter. */
  const TIRED_BATTER: LoadDecisionOptions = {
    editState: (state) => {
      const [away] = state.playerOverrides as Record<string, { nickname: string }>[];
      for (const id of ["vis_ph1", "vis_ph2"])
        away[id].nickname = `Maximiliano Featherstonehaugh-Villanueva ${id.at(-1)}`;
      state.batterPlateAppearances = [{ vis_b2: 4 }, {}];
    },
  };

  const DECISIONS: [string, Question, LoadDecisionOptions?][] = [
    ["pinch hitter for a tired batter", "pinch hitter", TIRED_BATTER],
    ["intentional walk", "intentional walk"],
  ];

  for (const [name, question, options] of DECISIONS) {
    test(`everything is in reach on phones: ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await page.clock.install();
      await importDecision(page, question, options);
      const panel = page.getByTestId("manager-decision-panel");
      await expect(panel).toBeVisible({ timeout: 10_000 });
      // Stops the ten-second countdown, so that every size sees the same decision.
      // The clock runs on until it is told to stop, which takes a slow machine a while.
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));

      for (const [width, height] of PHONES) {
        await test.step(`${width}x${height}`, async () => {
          await page.setViewportSize({ width, height });
          const parts = [
            ...(await panel.locator("button, select").all()),
            panel.getByText(/auto-skip/),
          ];
          for (const part of parts) {
            expect(await canReach(part)).toBe(true);
            await expect(part).toBeInViewport({ ratio: 0.99 });
            // A trial click fails when something else covers the control.
            await part.click({ trial: true, timeout: 3_000 });
          }
          // Decision and Manager share one dock. Check both, one at a time.
          await openClassicPanel(page);
          const manager = page.getByRole("region", { name: "Manager", exact: true });
          await expect(manager).toHaveCSS("overflow-y", "auto");
          const substitution = manager.getByRole("button", { name: "Substitution", exact: true });
          expect(await canReach(substitution)).toBe(true);
          await substitution.click({ trial: true, timeout: 3_000 });
          await expect(substitution).toBeInViewport({ ratio: 0.99 });
          await page.getByLabel("Close manager").click();
          await expect(panel).toBeVisible();
        });
      }

      if (question !== "pinch hitter") return;
      await expect(panel).toContainText(/Batting now.*tired \(/);
      // A substitution can be made on a small phone while the decision waits.
      await page.setViewportSize({ width: 360, height: 640 });
      await openClassicPanel(page);
      await page.getByRole("button", { name: /Substitution/ }).click();
      const controls = page.getByTestId("substitution-panel").locator("button, select");
      await expect(controls.first()).toBeVisible();
      for (const control of await controls.all()) {
        if (await control.isDisabled()) continue;
        await control.click({ trial: true, timeout: 3_000 });
      }
    });
  }

  test("the pinch hitter list says who fits the pitcher, and waits without a limit", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("decisionSeconds", "0"));
    await page.clock.install();
    // Worked out from the players, not taken from the save.
    const [current, lefty, righty] = ["-5%", "+8%", "-5%"];
    await loadFixture(
      page,
      "pending-decision-pinch-hitter-handedness.json",
      "pending-decision-pinch-hitter-teams.json",
    );

    const panel = page.getByTestId("manager-decision-panel");
    await expect(panel).toBeVisible({ timeout: 10_000 });

    await expect(panel.getByText(/send up a pinch hitter against a right-hander/i)).toBeVisible();
    await expect(
      panel.getByText(new RegExp(`Batting now.*: contact .*matchup ${current}`)),
    ).toBeVisible();
    await expect(
      panel.getByText(`Your pick: contact +10, power +0, matchup ${lefty}`),
    ).toBeVisible();

    const pinchHitterSelect = page.getByTestId("pinch-hitter-select");
    // Option format: "Name (Pos): contact +N, power +N, matchup +N%"
    // Assert per-option to avoid false positives from cross-option regex matching.
    const jLeeOption = pinchHitterSelect.locator("option").filter({ hasText: /^J\. Lee \(LF\)/ });
    const kPatelOption = pinchHitterSelect
      .locator("option")
      .filter({ hasText: /^K\. Patel \(DH\)/ });

    await expect(jLeeOption).toHaveCount(1);
    await expect(kPatelOption).toHaveCount(1);

    await expect(jLeeOption).toHaveText(`J. Lee (LF): contact +10, power +0, matchup ${lefty}`);
    await expect(kPatelOption).toHaveText(
      `K. Patel (DH): contact +0, power +10, matchup ${righty}`,
    );

    // It can be read, and stays inside its panel.
    const list = pinchHitterSelect;
    const seen = await list.evaluate((select) => {
      const luminance = (color: string) => {
        const [r, g, b] = color.match(/[\d.]+/g)!.map((part) => {
          const c = Number(part) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const { color, backgroundColor } = getComputedStyle(select);
      const [text, back] = [luminance(color), luminance(backgroundColor)];
      const panel = select.closest('[data-testid="manager-decision-panel"]')!;
      return {
        contrast: (Math.max(text, back) + 0.05) / (Math.min(text, back) + 0.05),
        spill:
          select.getBoundingClientRect().right -
          (panel.getBoundingClientRect().right - parseFloat(getComputedStyle(panel).paddingRight)),
      };
    });
    expect(seen.contrast).toBeGreaterThan(4.5);
    expect(seen.spill).toBeLessThanOrEqual(1);

    // With no limit it waits longer than the usual ten seconds, until an answer closes it.
    await expect(panel).toContainText("The game waits for your answer");
    await page.clock.runFor(15_000);
    await expect(panel).toContainText("The game waits for your answer");
    await panel.getByRole("button").first().click();
    await expect(panel).toBeHidden();
  });
});
