import { expect, type Locator, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { openPlayer, openWholeNewTeam, resetAppState } from "../utils/helpers";

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");

const expectNoSidewaysScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
    .toBeLessThanOrEqual(0);

async function audit(region: Locator, screen: string) {
  const issues = await region.evaluate(async (element) => {
    await document.fonts.ready;
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    const { violations } = await axe.run(element, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
    });
    return violations.map(({ id, nodes }) => [id, ...nodes.map(({ html }) => html)]);
  });
  expect.soft(issues, screen).toEqual([]);
}

/** Also the text that has its size in pixels, as when a browser enlarges only the text. */
const doubleText = (region: Locator) =>
  region.evaluate((element) => {
    const all = [...element.querySelectorAll<HTMLElement>("button, span, strong")];
    const sizes = all.map((one) => parseFloat(getComputedStyle(one).fontSize));
    all.forEach((one, i) => one.style.setProperty("font-size", `${sizes[i] * 2}px`, "important"));
    const cut = all.filter(
      (one) => one.clientWidth > 1 && one.scrollWidth > one.clientWidth && one.textContent?.trim(),
    );
    if (cut.length) throw new Error(`Cut off: ${cut.map((one) => one.textContent).join(", ")}`);
  });

const PAGES = {
  practice: async (page: Page) => {
    await page.goto("/practice/batting");
    await expect(page.getByTestId("batter-stage")).toBeVisible({ timeout: 30_000 });
  },
  editor: async (page: Page) => {
    await resetAppState(page);
    await openWholeNewTeam(page, "Bay Owls");
    await openPlayer(page);
  },
} as const;
const REGION = {
  practice: "batting-practice-page",
  editor: "manage-teams-editor-shell",
} as const;
const MAIN = { practice: "start-practice", editor: "custom-team-player-done" } as const;

for (const kind of ["practice", "editor"] as const) {
  test.describe(`The page of one player: ${kind}`, { tag: "@desktop-only" }, () => {
    test.describe("on a phone", () => {
      test.use({ viewport: { width: 390, height: 780 } });

      test("everybody is in a window that the name opens, or comes with the arrows, all by keyboard", async ({
        page,
      }) => {
        await PAGES[kind](page);
        await page.evaluate(AXE);
        const opener = page.getByTestId("choose-player");
        const before = await opener.innerText();
        const window = page.getByTestId("choose-player-window");
        await expect(page.getByTestId("player-side")).toHaveCount(0);

        await opener.press("Enter");
        const current = window.locator('[aria-current="true"]');
        await expect(current).toBeFocused();
        await expect(current).toHaveCount(1);
        await audit(window, "Everybody in a window");
        await page.keyboard.press("Escape");
        await expect(window).toBeHidden();
        await expect(opener).toBeFocused();
        expect(await opener.innerText()).toBe(before);

        await opener.press("Enter");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        await expect(window).toBeHidden();
        await expect(opener).toBeFocused();
        await expect(opener).toContainText("2 of ");
        await audit(page.getByTestId(REGION[kind]), "One player");

        // The arrows say who comes next, and keep the focus.
        const next = page.getByTestId("next-player");
        const name = (await next.getAttribute("aria-label"))!.replace("Next: ", "");
        await next.press("Enter");
        await expect(page.getByTestId("choose-player")).toContainText(name);
        await expect(next).toBeFocused();
        const previous = page.getByTestId("previous-player");
        await previous.press("Enter");
        await expect(previous).toBeFocused();
        await expect(opener).toContainText("2 of ");
      });
    });

    test("everything can be reached on phones, a tablet and a desktop", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await PAGES[kind](page);
      for (const [name, viewport, fontSize] of [
        ["the smallest phone", { width: 320, height: 568 }, "100%"],
        ["a phone held sideways", { width: 844, height: 390 }, "100%"],
        ["a tablet", { width: 800, height: 1100 }, "100%"],
        ["a desktop", { width: 1280, height: 720 }, "100%"],
        // Last, since the doubled text stays.
        ["a phone with doubled text", { width: 390, height: 780 }, "200%"],
      ] as const)
        await test.step(name, async () => {
          await page.setViewportSize(viewport);
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
          }, fontSize);
          if (fontSize === "200%")
            await doubleText(page.getByTestId("choose-player").locator(".."));
          await expectNoSidewaysScroll(page);
          // It is there without looking for it.
          // Not 1: Safari rounds to a little less.
          await expect(page.getByTestId(MAIN[kind])).toBeInViewport({ ratio: 0.99 });
          await expect(page.getByTestId("next-player")).toBeInViewport({ ratio: 0.99 });
          const fields = page.getByTestId(REGION[kind]).locator("select:visible, input:visible");
          expect(await fields.count()).toBeGreaterThanOrEqual(4);
          for (const field of await fields.all()) {
            await field.scrollIntoViewIfNeeded();
            // Nothing lies over it.
            await field.click({ trial: true });
          }
        });
    });
  });
}

test.describe("The page of one player on a low phone", () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test(
    "a swipe on the fields goes on to the last one",
    { tag: ["@desktop-only", "@chromium-only"] },
    async ({ page }) => {
      await PAGES.editor(page);
      const last = page.getByTestId(REGION.editor).locator("select:visible, input:visible").last();
      await expect(last).not.toBeInViewport();
      const tab = (await page.getByRole("tab").first().boundingBox())!;
      const done = (await page.getByTestId(MAIN.editor).boundingBox())!;
      const start = (tab.y + tab.height + done.y) / 2;
      const client = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
        client.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y === undefined ? [] : [{ x: 160, y }],
        });
      // One finger at a time: a browser scrolls one part after the other.
      await expect(async () => {
        await touch("touchStart", start);
        for (let step = 1; step <= 10; step++) await touch("touchMove", start - step * 16);
        await touch("touchEnd");
        await expect(last).toBeInViewport({ ratio: 1, timeout: 500 });
      }).toPass();
      await last.click({ trial: true });
    },
  );
});

test.describe("The page of one player on a desktop", { tag: "@desktop-only" }, () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("the list beside the picture follows the arrows", async ({ page }) => {
    await PAGES.practice(page);
    await page.evaluate(AXE);
    const side = page.getByTestId("player-side");
    await expect(page.getByTestId("choose-player")).toHaveCount(0);
    // Back from the first is the last, who is far down.
    await page.getByTestId("previous-player").click();
    const current = side.locator('[aria-current="true"]');
    await expect(current).toHaveCount(1);
    await expect(current).toBeInViewport({ ratio: 0.9 });
    await side.getByTestId("player-choice").first().click();
    await expect(page.getByTestId("previous-player")).toBeVisible();
    await expect(side.getByTestId("player-choice").first()).toHaveAttribute("aria-current", "true");
    await audit(page.getByTestId(REGION.practice), "Practice on a desktop");
  });
});
