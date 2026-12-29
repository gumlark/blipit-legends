import { expect, type Page, test } from "@playwright/test";

import {
  decisionPanel,
  loadScenario,
  openIn,
  playOn,
  pressDecision,
  type Scenario,
  skipPlay,
} from "../utils/broadcastManager";
import { type Question, runnerOn } from "../utils/decisionMoments";
import { playbackButton, SOFTWARE_3D } from "../utils/helpers";

/** What a steal or an intentional walk risks, and how the manager's answer turned out. */

test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

const result = (page: Page) => page.getByTestId("manager-call-result");
const risks = (page: Page, open = false) =>
  decisionPanel(page).getByRole("button", {
    name: open ? "Hide the risks" : "What are the risks?",
  });

const ask = async (page: Page, question: Question, more: Scenario = {}) => {
  await openIn(page, "broadcast");
  await loadScenario(page, { question, ...more });
  await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });
};

const waitForResult = (page: Page) =>
  expect(async () => {
    await skipPlay(page);
    await expect(result(page)).toBeVisible({ timeout: 150 });
  }).toPass({ timeout: 60_000, intervals: [100] });

/** Notes each followed question and each result in the order in which the page shows them. */
const noteWhatIsShown = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = [];
    let last = "";
    const look = () => {
      const panel = document.querySelector('[data-testid="manager-decision-panel"]');
      const asked = /Steal attempt|Intentional walk/i.exec(panel?.textContent ?? "")?.[0];
      const told = document.querySelector('[data-testid="manager-call-result"]')?.textContent;
      const now = `${asked ?? ""}|${told ?? ""}`;
      if (now === last) return;
      const [askedBefore, toldBefore] = last.split("|");
      if (told && told !== toldBefore) seen.push(told);
      if (asked && asked !== askedBefore) seen.push("asked");
      last = now;
    };
    new MutationObserver(look).observe(document, {
      characterData: true,
      childList: true,
      subtree: true,
    });
    Object.assign(window, { seenByManager: seen });
  });

test.describe(
  "What a manager's decision risks and how it turned out",
  { tag: "@desktop-only" },
  () => {
    const ANSWERS: [Question, string, RegExp][] = [
      ["steal", "Yes, steal!", /^Your call: steal\. /],
      ["steal", "Skip", /^Your call: no steal\. (The|It) /],
      [
        "intentional walk",
        "Yes, walk them",
        /^Your call: intentional walk\. The batter is on first/,
      ],
      [
        "intentional walk",
        "Skip",
        /^Your call: pitch to the batter\. (The batter|The pitch hit|A runner was thrown out)/,
      ],
    ];
    for (const [question, answer, told] of ANSWERS)
      test(`${question}, ${answer}: one result, and reading the risks changes nothing`, async ({
        browser,
      }) => {
        const play = async (reading: boolean) => {
          const context = await browser.newContext();
          const page = await context.newPage();
          await noteWhatIsShown(page);
          await ask(page, question);
          await expect(result(page)).toHaveCount(0);
          if (reading) {
            await risks(page).click();
            await expect(page.getByTestId("decision-help")).toContainText("Pausing stops");
          }
          await pressDecision(page, answer);
          const { lines } = await playOn(page, 8);
          const seen = await page.evaluate(
            () => (window as unknown as { seenByManager: string[] }).seenByManager,
          );
          await context.close();
          return { lines, seen };
        };
        const [read, unread] = await Promise.all([play(true), play(false)]);
        expect(read.lines).toEqual(unread.lines);
        expect(read.seen.slice(0, 2)).toEqual(unread.seen.slice(0, 2));
        for (const { seen } of [read, unread]) {
          expect(seen[0]).toBe("asked");
          expect(seen[1]).toMatch(told);
          // Never two results for one question, nor a question whose answer went unmentioned.
          seen.forEach((entry, i) => expect(entry === "asked").toBe(i % 2 === 0));
        }
      });

    test("the risks can be read with the game paused, and time running out is told", async ({
      page,
    }) => {
      await ask(page, "steal");
      await playbackButton(page).click();
      await risks(page).click();
      await expect(decisionPanel(page)).toContainText("timer paused");
      const clock = decisionPanel(page).getByRole("progressbar");
      const left = await clock.getAttribute("aria-valuenow");
      await page.waitForTimeout(2_500);
      await expect(clock).toHaveAttribute("aria-valuenow", left!);
      await playbackButton(page).click();
      await expect(decisionPanel(page)).toHaveCount(0, { timeout: 20_000 });
      await waitForResult(page);
      await expect(result(page)).toHaveText(/^Time ran out, so no steal\. (The|It) /);
    });

    test("somebody who watches is told nothing", async ({ page }) => {
      await noteWhatIsShown(page);
      await openIn(page, "broadcast");
      await loadScenario(page, { question: "steal", managerMode: false });
      await playOn(page, 8);
      expect(
        await page.evaluate(() => (window as unknown as { seenByManager: string[] }).seenByManager),
      ).toEqual([]);
    });

    test("the question and its result survive a reload", async ({ page }) => {
      await ask(page, "steal");
      await risks(page).click();
      await page.reload();
      await expect(decisionPanel(page)).toBeVisible({ timeout: 120_000 });
      // Somebody who wanted to read them finds them open.
      await expect(risks(page, true)).toBeVisible();
      await pressDecision(page, "Yes, steal!");
      await waitForResult(page);
      await playbackButton(page).click();
      const told = await result(page).textContent();
      await page.reload();
      await expect(result(page)).toHaveText(told!, { timeout: 120_000 });
    });

    for (const [width, height] of [
      [360, 640],
      [640, 360],
      [667, 375],
      [844, 390],
      [1280, 720],
    ])
      test(`everything fits at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        // The longer of the two questions about a steal.
        await ask(page, "steal", {
          state: runnerOn(1),
          decisionValues: { buntEnabled: false, pinchHitterEnabled: false, stealMinOfferPct: 62 },
        });
        await expect(decisionPanel(page)).toContainText("from 2nd base");
        await risks(page).click();
        const buttons = [...(await decisionPanel(page).getByRole("button").all())];
        expect(buttons).toHaveLength(3);
        for (const part of [
          ...buttons,
          decisionPanel(page).getByRole("progressbar"),
          page.getByTestId("decision-help"),
        ])
          await expect(part).toBeInViewport({ ratio: 1 });
        await pressDecision(page, "Yes, steal!");
        await waitForResult(page);
        // Beside or above the Radio field, never behind it.
        const covered = await result(page).evaluate((element) => {
          const { left, right, top, height } = element.getBoundingClientRect();
          element.style.pointerEvents = "auto";
          return [left + 4, (left + right) / 2, right - 4].some(
            (x) => document.elementFromPoint(x, top + height / 2) !== element,
          );
        });
        expect(covered).toBe(false);
      });
  },
);
