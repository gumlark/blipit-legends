import { expect, test } from "@playwright/test";

import {
  decisionPanel,
  decisionText,
  loadScenario,
  openIn,
  playOn,
  type Scenario,
  type View,
} from "../utils/broadcastManager";
import { SOFTWARE_3D } from "../utils/helpers";

test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

interface Case {
  name: string;
  scenario: Scenario;
  /** Every button, and what the play-by-play must say first when the answer is an action. */
  answers: Record<string, RegExp | null>;
}

const CASES: Case[] = [
  {
    name: "steal",
    scenario: { question: "steal" },
    answers: { "Yes, steal!": /steal/i, Skip: null },
  },
  {
    name: "bunt",
    scenario: { question: "bunt" },
    answers: { "Yes, bunt!": /bunt/i, Skip: null },
  },
  {
    name: "3-0 count",
    scenario: { question: "3-0 count" },
    answers: { Skip: null, "Take the pitch": null, "Green light": null },
  },
  {
    name: "0-2 count",
    scenario: { question: "0-2 count" },
    answers: { Skip: null, "Short swing": null, "Normal swing": null },
  },
  {
    name: "intentional walk",
    scenario: { question: "intentional walk" },
    answers: { "Yes, walk them": /intentional/i, Skip: null },
  },
  {
    name: "pinch hitter from the bench",
    scenario: { question: "pinch hitter" },
    answers: { "Send up pinch hitter": /J\. Lee in for C\. Park/, Skip: null },
  },
  {
    name: "pinch hitter by strategy",
    scenario: { question: "pinch hitter", state: { rosterBench: [[], []] } },
    answers: {
      Skip: null,
      Balanced: /balanced strategy/,
      Aggressive: /aggressive strategy/,
      Patient: /patient strategy/,
      Contact: /contact strategy/,
      Power: /power strategy/,
    },
  },
];

const LINES = 8;

test.describe("3D manager decisions match Classic", { tag: "@desktop-only" }, () => {
  for (const { name, scenario, answers } of CASES) {
    for (const [answer, outcome] of Object.entries(answers)) {
      test(`${name}: ${answer}`, async ({ browser }) => {
        const watch = async (view: View) => {
          const context = await browser.newContext();
          const page = await context.newPage();
          await openIn(page, view);
          await loadScenario(page, scenario);
          await expect(decisionPanel(page)).toBeVisible({ timeout: 30_000 });
          const asked = await decisionText(page);
          // A strategy's button also says what it does, after its name.
          const all = decisionPanel(page).getByRole("button").filter({ hasNotText: "the risks" });
          const texts = await all.evaluateAll((elements) =>
            elements.map((button) => (button.querySelector("span > span") ?? button).textContent),
          );
          // An icon in front of the words leaves a space.
          const buttons = texts.map((text) => text.trim());
          await all.nth(buttons.indexOf(answer)).click();
          const after = await playOn(page, LINES);
          await context.close();
          return { asked, buttons, ...after };
        };
        const [classic, broadcast] = await Promise.all([watch("classic"), watch("broadcast")]);
        expect(classic.buttons).toEqual(Object.keys(answers));
        if (outcome) expect(classic.lines[0]).toMatch(outcome);
        expect(broadcast).toEqual(classic);
      });
    }
  }

  for (const view of ["classic", "broadcast"] as const) {
    test(`the 3-0 choices fit a small phone in ${view}`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 320, height: 568 } });
      const page = await context.newPage();
      await openIn(page, view);
      await loadScenario(page, { question: "3-0 count" });
      const panel = decisionPanel(page);
      await expect(panel).toBeVisible({ timeout: 30_000 });
      await expect(panel).toContainText("He decides, and usually lets it go.");
      for (const name of ["Skip", "Take the pitch", "Green light"])
        await expect(panel.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
      await context.close();
    });
  }
});
