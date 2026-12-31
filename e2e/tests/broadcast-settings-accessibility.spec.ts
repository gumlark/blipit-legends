import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { loadScenario, openIn } from "../utils/broadcastManager";
import { SOFTWARE_3D } from "../utils/helpers";

/** Settings and the camera menu for people who use a keyboard, a screen reader or zoom. */
test.use({ launchOptions: SOFTWARE_3D });
test.describe.configure({ timeout: 240_000 });

const AXE = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");
const QUIET = { state: { pendingDecision: null, baseLayout: [0, 0, 0], outs: 0 } };
const PAGES = [/^Captions and voices/, /^All volumes/, /^Picture quality/, /^Motion/];

type Axe = {
  run: (
    where: Element,
    options: object,
  ) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }>;
};

/** What the axe rules for WCAG 2.2 A and AA find wrong inside the open panel. */
const wcagProblems = async (page: Page, name: string) => {
  const panel = page.getByRole("region", { name, exact: true });
  // Colors are measured once the sheet has come to rest.
  await panel.evaluate((element) =>
    Promise.all(element.getAnimations().map(({ finished }) => finished)),
  );
  await page.evaluate(AXE);
  return panel.evaluate(async (element) => {
    const { violations } = await (window as unknown as { axe: Axe }).axe.run(element, {
      runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"],
    });
    return violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(" ")}`);
  });
};

/** Everything in the panel, by Tab: in sight, not under its title, and large enough to tap. */
const walk = async (page: Page, name: string, key: "Tab" | "Shift+Tab" = "Tab") => {
  const panel = page.getByRole("region", { name, exact: true });
  const count = await panel.evaluate(
    (element) => element.querySelectorAll("button:enabled, input:enabled, select:enabled").length,
  );
  const wrong: string[] = [];
  for (let i = 0; i < count; i++) {
    const problem = await panel.evaluate((element) => {
      const focused = document.activeElement!;
      const what = focused.getAttribute("aria-label") ?? focused.textContent?.slice(0, 40);
      if (!element.contains(focused)) return `the focus left the panel for ${what}`;
      const box = focused.getBoundingClientRect();
      // A tap on the words of a checkbox counts too.
      const target = (focused.closest("label") ?? focused).getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      if (!top || !(focused.contains(top) || top.contains(focused))) return `${what} is covered`;
      if (Math.round(target.height) < 44) return `${what} is ${target.height} high`;
      return null;
    });
    if (problem) wrong.push(problem);
    await page.keyboard.press(key);
  }
  return wrong;
};

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const [screen, width, height] of [
  ["a phone", 390, 844],
  ["a phone at the smallest width", 320, 568],
  ["a phone on its side", 740, 360],
  ["a laptop", 1280, 800],
  ["a laptop zoomed to 200%", 640, 400],
] as const) {
  test(`settings and cameras are accessible on ${screen}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openIn(page, "broadcast");
    await loadScenario(page, QUIET);
    await page.getByRole("button", { name: "Pause", exact: true }).press("Enter");

    const gear = page.getByRole("button", { name: "Broadcast settings", exact: true });
    await gear.press("Enter");
    const close = page.getByRole("button", { name: "Close broadcast settings" });
    await expect(close).toBeFocused();
    expect(await wcagProblems(page, "Settings")).toEqual([]);
    expect(await walk(page, "Settings")).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    for (const name of PAGES) {
      const row = page.getByTestId("broadcast-settings").getByRole("button", { name });
      const title = (await row.locator("strong").textContent())!;
      await row.press("Enter");
      const back = page.getByRole("button", { name: "Back to all settings" });
      await expect(back).toBeFocused();
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      expect(await wcagProblems(page, title), title).toEqual([]);
      expect(await walk(page, title), title).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await back.focus();
      await page.keyboard.press("Escape");
      await expect(row).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(close).toBeHidden();
    await expect(gear).toBeFocused();

    const camera = page.getByRole("button", { name: "Camera", exact: true });
    const narrowest = await page
      .getByTestId("broadcast-transport")
      .getByRole("button")
      .evaluateAll((all) => Math.min(...all.map((one) => one.getBoundingClientRect().width)));
    expect(narrowest).toBeGreaterThanOrEqual(44);
    await camera.press("Enter");
    await expect(page.getByRole("button", { name: "Close camera" })).toBeFocused();
    expect(await wcagProblems(page, "Camera")).toEqual([]);
    expect(await walk(page, "Camera")).toEqual([]);
    const choices = page.getByRole("group", { name: "Camera" });
    const behind = choices.getByRole("button", { pressed: false }).first();
    await behind.focus();
    const chosen = (await behind.textContent())!;
    // Arrows leave a running game alone. Only a press changes the picture.
    await page.keyboard.press("ArrowDown");
    await expect(behind).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(choices.getByRole("button", { pressed: true })).toHaveText(chosen);

    // A seat and a player stand in the same menu, under the same three ways, which stay put.
    const ways = page.getByRole("group", { name: "Watch from" });
    const menu = page.getByRole("region", { name: "Camera", exact: true });
    await page.getByRole("button", { name: "Close camera" }).focus();
    const before = [await menu.boundingBox(), await ways.boundingBox()];
    for (const name of ["A seat", "A player"]) {
      const way = ways.getByRole("button", { name });
      await way.press("Enter");
      await expect(way).toHaveAttribute("aria-pressed", "true");
      await expect(way).toBeFocused();
      expect([await menu.boundingBox(), await ways.boundingBox()], name).toEqual(before);
      expect(await wcagProblems(page, "Camera"), name).toEqual([]);
      await page.getByRole("button", { name: "Close camera" }).focus();
      expect(await walk(page, "Camera"), name).toEqual([]);
      // And back up, where the tabs lie over what scrolls.
      const last = menu.locator("button, input, select").last();
      await last.focus();
      expect(await walk(page, "Camera", "Shift+Tab"), name).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    await page.getByRole("button", { name: "Close camera" }).focus();
    await page.keyboard.press("Escape");
    await expect(camera).toBeFocused();
  });
}

test("the camera menu stays in front when the picture goes to full screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openIn(page, "broadcast");
  await loadScenario(page, QUIET);
  await page.getByRole("button", { name: "Pause", exact: true }).press("Enter");
  await page.getByRole("button", { name: "Camera", exact: true }).press("Enter");
  const seat = page.getByRole("button", { name: "A seat", exact: true });
  await seat.press("Enter");
  await page.keyboard.press("f");
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(seat).toBeFocused();
  // A real tap, which fails if the picture lies over the button.
  await page.getByRole("button", { name: "A player", exact: true }).click();
  await expect(page.getByTestId("eyes-picker")).toBeVisible();
});

for (const [screen, width, height] of [
  ["a phone", 390, 844],
  ["a phone at the smallest width", 320, 568],
  ["a phone on its side", 740, 360],
  ["a laptop", 1280, 800],
] as const) {
  test(`practice's pause menu is accessible on ${screen}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() =>
      localStorage.setItem(
        "broadcastSettings",
        JSON.stringify({ quality: "low", renderScale: 50 }),
      ),
    );
    await page.goto("/practice/batting");
    await page.getByTestId("start-practice").click();
    await expect(page.getByTestId("batting-stage")).toHaveAttribute("data-ready", "true", {
      timeout: 120_000,
    });
    const pause = page.getByRole("button", { name: "Pause", exact: true });
    await pause.press("Enter");
    const goOn = page.getByRole("button", { name: "Go on" });
    await expect(goOn).toBeFocused();
    await page.getByRole("button", { name: "Tap", exact: true }).press("Enter");
    await expect(page.getByRole("button", { name: /^Straight/ })).toBeVisible();
    await page.getByRole("button", { name: "Close and play" }).focus();
    expect(await wcagProblems(page, "Paused")).toEqual([]);
    expect(await walk(page, "Paused")).toEqual([]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    for (const title of ["Batting help", "Picture, sound and captions"]) {
      const row = page.getByTestId("practice-pause").getByRole("button", { name: title });
      await row.press("Enter");
      await expect(page.getByRole("button", { name: "Back to the pause menu" })).toBeFocused();
      expect(await wcagProblems(page, title), title).toEqual([]);
      expect(await walk(page, title), title).toEqual([]);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await page.getByRole("button", { name: "Back to the pause menu" }).focus();
      await page.keyboard.press("Escape");
      await expect(row).toBeFocused();
    }
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("practice-pause")).toBeHidden();
    await expect(page.getByTestId("batting-stage")).toBeFocused();
  });
}
