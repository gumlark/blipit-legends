import { expect, type Page, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { enter3D, SOFTWARE_3D } from "../utils/helpers";

test.use({ hasTouch: true, launchOptions: SOFTWARE_3D });
const axe = readFileSync(createRequire(__filename).resolve("axe-core/axe.min.js"), "utf8");
async function audit(page: Page) {
  await page.evaluate(axe);
  const issues = await page.evaluate(async () => {
    const { violations } = await (window as unknown as { axe: typeof import("axe-core") }).axe.run(
      document,
      { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    );
    return violations.map((v) => [v.id, ...v.nodes.map((n) => n.html)]);
  });
  expect.soft(issues).toEqual([]);
}

for (const [width, height] of [
  [1280, 800],
  [390, 844],
  [740, 360],
] as const) {
  test("Pitching practice at " + width + " @desktop-only", async ({ page }) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await enter3D(page, { soundOff: true });
    await page.goto("/practice");
    const beta = "Beta · Subject to change";
    const startPitching = page.getByTestId("practice-pitching");
    await expect(startPitching).toHaveAccessibleDescription(beta);
    await startPitching.click();
    const enter = page.getByRole("button", { name: "Enter bullpen" });
    await expect(enter).toBeVisible();
    await expect(enter).toHaveAccessibleDescription(beta);
    const stage = page.getByTestId("batter-stage");
    await expect(stage).toHaveAttribute("aria-label", "Pitcher");
    if (width === 1280) {
      await page.getByTestId("player-side").getByTestId("player-choice").last().click();
    } else {
      await stage.getByTestId("choose-player").click();
      const picker = page.getByTestId("choose-player-window");
      await expect(picker.locator('[aria-current="true"]')).toBeFocused();
      // Like the batting picker, rapid second taps are intentionally ignored.
      await picker.getByTestId("player-choice").last().press("Enter");
      await expect(picker).toBeHidden();
    }
    await stage.getByTestId("next-player").click();
    await audit(page);
    await page.getByLabel("Hitter’s team").selectOption({ index: 1 });
    await expect(stage).toHaveAttribute("aria-label", "Batter");
    await stage.getByTestId("next-player").click();
    const hitter = page.getByRole("button", { name: /^Hitter ·/ });
    await expect(hitter).toHaveAttribute("aria-pressed", "true");
    const name = await hitter.innerText();
    await page.getByRole("button", { name: /^Pitcher ·/ }).click();
    await expect(stage).toHaveAttribute("aria-label", "Pitcher");
    await expect(hitter).toHaveText(name);
    await enter.click();
    const zone = page.getByRole("application", { name: "Draw a pitch" });
    await expect(zone).toHaveAttribute("data-phase", "ready");
    await expect(zone).toBeFocused();
    await audit(page);
    const pause = page.getByRole("button", { name: "Pause", exact: true });
    await expect(pause).toBeInViewport({ ratio: 1 });
    const buttons = page.getByRole("navigation", { name: "Repertoire" });
    await expect(buttons).toHaveCount(0);
    await expect(zone).toBeInViewport({ ratio: 0.95 });
    const marker = await page.getByTestId("pitch-start").boundingBox();
    expect(Math.abs(marker!.width - marker!.height)).toBeLessThan(0.5);
    const ring = await zone.locator('circle[stroke="#ffcb56"]').boundingBox();
    if (width === 390) expect(ring!.width).toBeGreaterThan(55);
    const back = page.getByTestId("practice-leave");
    await expect(back).toBeInViewport({ ratio: 1 });
    const [start, end] = await zone.evaluate((el) => {
      const matrix = (el as SVGSVGElement).getScreenCTM()!;
      const ball = el.querySelector<SVGCircleElement>('[data-testid="pitch-start"]')!;
      return [ball.cy.baseVal.value, 0].map((y) => {
        const p = new DOMPoint(0, y).matrixTransform(matrix);
        return { x: p.x, y: p.y };
      });
    });

    if (width === 390) {
      const session = await page.context().newCDPSession(page);
      const touch = async (
        type: "touchStart" | "touchMove" | "touchEnd",
        point?: { x: number; y: number },
      ) => session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
      await touch("touchStart", start);
      await touch("touchMove", end);
      await touch("touchEnd");
      await session.detach();
    } else {
      await page.mouse.move(start!.x, start!.y);
      await page.mouse.down();
      await page.mouse.move(end!.x, end!.y, { steps: 12 });
      await page.mouse.up();
    }
    await expect(page.locator("main[data-practice-page] output")).toContainText("Shape");
    await expect(page.locator("main[data-practice-page] output")).toContainText("Good aim");
    await expect(page.getByTestId("pitch-crossing")).toHaveCount(1);
    await expect(page.getByText(/Aim 1\/1 · Target hits/)).toBeVisible();
    await page.getByText("Skip lesson").click();
    await zone.press("1");
    await zone.press("ArrowRight");
    await page.keyboard.down("Space");
    await page.keyboard.up("Space");
    await expect(page.locator("main[data-practice-page] output")).toContainText("Timing");
    await zone.press("p");
    const panel = page.getByTestId("practice-pause");
    await expect(panel).toBeVisible();
    await expect(panel.getByText(beta)).toBeVisible();
    await audit(page);
    await panel.getByText("Pitch guide", { exact: true }).click();
    await expect(panel.getByRole("listitem").first()).toContainText("1 ·");
    await page.keyboard.press("Escape");
    await panel.getByText("Pitching help", { exact: true }).click();
    await panel.getByText("Show helpers", { exact: true }).click();
    await page.keyboard.press("Escape");
    await panel.getByText("Picture, sound and captions", { exact: true }).click();
    await expect(panel.getByText("Field sounds", { exact: true })).toBeVisible();
    const fps = page.getByTestId("frame-rate");
    await expect(fps).toHaveCount(0);
    await panel.getByRole("checkbox", { name: "Show FPS" }).check();
    await page.keyboard.press("Escape");
    await panel.getByText("Pitch buttons", { exact: true }).click();
    await panel.getByText("Controls on left").click();
    await panel.getByText("Go on").click();
    await expect(zone).toBeFocused();
    await expect(zone.locator("rect")).toHaveCount(0);
    await expect(buttons).toBeVisible();
    await expect(fps).toBeInViewport({ ratio: 1 });
    await expect(fps).toHaveText(/WebGL 2 · \d+ FPS · \d+ ms max/);
    const ball = await page.getByTestId("pitch-start").boundingBox();
    const choices = await buttons.boundingBox();
    expect(
      ball!.y + ball!.height < choices!.y ||
        choices!.x + choices!.width < ball!.x ||
        ball!.x + ball!.width < choices!.x,
    ).toBe(true);
    await zone.press("0");
    await pause.click();
    await panel.getByText("Drills & chart").click();
    await page.getByText("Four corners").click();
    for (let i = 0; i < 5; i++) {
      await zone.press("Enter");
      await expect(zone).toHaveAttribute("data-phase", "ready");
    }
    await expect(page.getByText("Set complete")).toBeVisible();
    await page.getByText("Back to mound").click();
    await pause.click();
    await panel.getByText("Choose another player").click();
    await expect(enter).toBeFocused();
    await enter.click();
    await expect(zone).toHaveAttribute("data-phase", "ready");
    await expect(zone).toBeFocused();
    await expect(page.getByText("Skip lesson")).toHaveCount(0);
    await expect(buttons).toHaveCount(0);
    await expect(fps).toBeVisible();
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 568 });
      const reading = await fps.boundingBox();
      const tips = await page.locator("main[data-practice-page] output").boundingBox();
      expect(reading!.y + reading!.height).toBeLessThanOrEqual(tips!.y);
    }
    await back.click();
    await expect(enter).toBeFocused();
    await expect(fps).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
