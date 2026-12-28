import { expect, type Page, test } from "@playwright/test";

import {
  decisionPanel,
  decisionText,
  loadScenario,
  openIn,
  pitchCount,
  playOn,
  press,
  pressDecision,
  scorebug,
  secondsLeft,
  skipPlayButton,
} from "../utils/broadcastManager";
import {
  configureNewGame,
  ensureMutedAnnouncementsInit,
  enter3D,
  showEveryPitch,
  SOFTWARE_3D,
} from "../utils/helpers";

// The saved situations all start from ph-visual-01. Only the drawing calls are
// suppressed in TV. The game still waits for the presentation to finish.
test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 180_000 });

const panel = (page: Page) => page.getByTestId("live-manager");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const tab = (page: Page, name: string) => panel(page).getByRole("tab", { name, exact: true });
const pause = (page: Page) => page.getByTestId("pause-play-button");
const quiet = {
  state: {
    inning: 3,
    inningRuns: [
      [0, 2],
      [3, 0],
    ],
    outs: 0,
    baseLayout: [0, 0, 0],
    baseRunnerIds: [null, null, null],
  },
};

test.describe("Live manager on a phone", { tag: "@desktop-only" }, () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Classic keeps a steal question while Help covers Other calls", async ({ page }) => {
    await page.clock.install();
    await openIn(page, "classic");
    await loadScenario(page, { question: "steal" });
    const question = decisionPanel(page);
    const other = button(page, "Other calls");
    await expect(question).toContainText("Steal attempt from 1st base?");
    await expect(question).toContainText("auto-skip");
    await page.clock.runFor(2_200);
    const left = await secondsLeft(page);
    expect(left).toBeLessThan(10);

    await other.tap();
    await expect(tab(page, "Bat")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page).getByRole("heading", { name: "Manager" })).toBeFocused();
    const help = panel(page).getByRole("button", { name: "Help", exact: true });
    await expect(help).toBeInViewport({ ratio: 0.99 });
    const box = await help.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    await help.tap();
    await expect(panel(page).getByRole("heading", { name: "Manager help" })).toBeFocused();
    await page.clock.runFor(12_000);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeVisible();
    await expect(help).toBeFocused();
    await page.clock.runFor(12_000);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(other).toBeFocused();
    await expect(question).toContainText("Steal attempt from 1st base?");
    // Allow one interval to straddle the tap. Neither a reset nor a timeout is valid.
    const restored = await secondsLeft(page);
    expect(restored).toBeGreaterThanOrEqual(left - 1);
    expect(restored).toBeLessThanOrEqual(left);

    await pause(page).tap();
    await expect(question).toContainText("timer paused");
    await pressDecision(page, "Yes, steal!");
    await expect(question).toHaveCount(0);
    await expect(pause(page)).toHaveAccessibleName("Resume game");
    await pause(page).tap();
    expect((await playOn(page, 1)).lines[0]).toMatch(/steal/i);
  });

  test("Radio returns to its fielding question and keeps a user pause", async ({ page }) => {
    await enter3D(page, {
      watching: "radio",
      pacing: "fast",
      muted: { booth: true, crowd: true, effects: true, music: true, pa: true },
    });
    await loadScenario(page, { question: "intentional walk" });
    await expect(page.getByTestId("radio-screen")).toBeVisible();
    await expect(decisionPanel(page)).toContainText("Issue an intentional walk?");
    await page.keyboard.press("k");
    await expect(decisionPanel(page)).toContainText("timer paused");
    const left = await secondsLeft(page);
    const other = button(page, "Other calls");
    await other.tap();
    await expect(tab(page, "Field")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page).getByRole("button", { name: /shift/i })).toHaveCount(0);
    await tab(page, "Settings").tap();
    await expect(tab(page, "Settings")).toHaveAttribute("aria-selected", "true");
    await expect(panel(page)).not.toContainText(/defensive shift/i);
    await panel(page)
      .getByRole("button", { name: /^Back to question/ })
      .tap();
    await expect(other).toBeFocused();
    await expect(decisionPanel(page)).toContainText("timer paused");
    expect(await secondsLeft(page)).toBe(left);
    await pressDecision(page, "Yes, walk them");
    await expect(decisionPanel(page)).toHaveCount(0);
    await expect(button(page, "Resume")).toBeVisible();
    await page.keyboard.press("k");
    expect((await playOn(page, 1)).lines[0]).toMatch(/intentional/i);
  });
});

test.describe("Live manager on desktop", { tag: "@desktop-only" }, () => {
  test("Classic holds across tab changes and releases only the manager hold", async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => localStorage.setItem("speed", "1200"));
    await openIn(page, "classic");
    await loadScenario(page, quiet);
    await showEveryPitch(page);
    const manager = button(page, "Manager");
    await manager.click();
    const hold = panel(page).getByRole("button", { name: "Hold", exact: true });
    await hold.click();
    const resume = panel(page).getByRole("button", { name: "Resume", exact: true });
    await expect(resume).toBeVisible();
    const log = page.getByTestId("play-by-play-log").locator("[data-log-index]");
    const lines = await log.allTextContents();
    await tab(page, "Bat").focus();
    for (const [key, name] of [
      ["ArrowRight", "Lineup"],
      ["End", "Settings"],
      ["Home", "Bat"],
    ]) {
      await page.keyboard.press(key);
      await expect(tab(page, name)).toBeFocused();
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true");
      await expect(resume).toBeVisible();
    }
    await page.clock.runFor(5_000);
    expect(await log.allTextContents()).toEqual(lines);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(manager).toBeFocused();
    await expect(pause(page)).toHaveAccessibleName("Pause game");
    await page.clock.runFor(3_000);
    await expect.poll(() => log.count()).toBeGreaterThan(lines.length);
  });

  test("TV lets the pitch finish before it offers calls", async ({ page }) => {
    await openIn(page, "broadcast", "realistic");
    await loadScenario(page, quiet);
    await expect(skipPlayButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(scorebug(page)).toContainText("C. Park batting");
    const manager = button(page, "Manager");
    await press(page, manager);
    await expect(panel(page)).toContainText("After this play");
    await expect(panel(page)).not.toContainText(/Take the pitch|Short swing/);
    await press(page, panel(page).getByRole("button", { name: "Hold", exact: true }));
    await expect(panel(page)).not.toContainText("After this play", { timeout: 60_000 });
    await expect(tab(page, "Bat")).toHaveAttribute("aria-selected", "true");
    await expect(skipPlayButton(page)).toBeDisabled();
    const pitches = await pitchCount(page);
    await tab(page, "Lineup").click();
    await expect(tab(page, "Lineup")).toHaveAttribute("aria-selected", "true");
    await tab(page, "Bat").click();
    expect(await pitchCount(page)).toBe(pitches);
    await panel(page).getByRole("button", { name: "Close manager" }).click();
    await expect(manager).toBeFocused();
    await expect.poll(() => pitchCount(page), { timeout: 30_000 }).toBeGreaterThan(pitches);
  });

  test("a new stock exhibition offers a 74% steal after a first-pitch single", async ({ page }) => {
    // resetAppState and the saved-game helpers intentionally suppress these two clubs.
    await openIn(page, "classic");
    await ensureMutedAnnouncementsInit(page);
    await page.goto("/");
    await page.getByTestId("home-new-game-button").click();
    const swap = button(page, "Swap home and away");
    await expect(swap).toBeEnabled({ timeout: 30_000 });
    const away = page.getByTestId("new-game-custom-away-team-select");
    if ((await away.inputValue()) === "ct_demo_riv") await swap.click();
    await expect(away).toHaveValue("ct_demo_lak");
    await expect(page.getByTestId("new-game-custom-home-team-select")).toHaveValue("ct_demo_riv");
    // h is 17 in base 36. A fresh profile keeps Balanced and the 72% steal threshold.
    await configureNewGame(page, { seed: "h", managedTeam: "0" });
    await page.getByRole("radio", { name: /^Day\b/i }).check();
    await page.getByTestId("play-ball-button").click();
    await expect(page.locator('[data-engine="new"]')).toHaveCount(1, { timeout: 30_000 });
    const question = decisionPanel(page);
    await expect(question).toContainText("Steal attempt from 1st base?", { timeout: 30_000 });
    await pause(page).click();
    await expect(question).toContainText("timer paused");
    const asked = await decisionText(page);
    expect(asked).toContain("74%");
    await showEveryPitch(page);
    // The weather report is entry zero. The first pitch must put the leadoff hitter on first.
    const log = page.getByTestId("play-by-play-log");
    await expect(log.locator('[data-log-index="1"]')).toContainText(/\bsingles?\b/i);
    const other = button(page, "Other calls");
    await other.click();
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole("button", { name: "Close manager" }).click();
    await expect(other).toBeFocused();
    expect(await decisionText(page)).toBe(asked);
    await expect(pause(page)).toHaveAccessibleName("Resume game");
  });
});
