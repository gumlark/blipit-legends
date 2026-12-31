import { expect, type Locator, type Page, test } from "@playwright/test";

import { openPlayer, openWholeNewTeam, resetAppState } from "../utils/helpers";

async function preview(page: Page) {
  const stage = page.getByTestId("team-stage");
  const model = stage.getByTestId("uniform-model");
  await expect(model).toHaveAttribute("data-ready", "true", { timeout: 60_000 });
  const surface = model.getByTestId("look-surface");
  await expect(surface).toHaveAccessibleName(/\S/);
  await expect(surface).toHaveAttribute("tabindex", "0");
  await expect(surface).toHaveAccessibleDescription(/drag.*zoom/i);
  const button = (name: string) => stage.getByRole("button", { name, exact: true });
  return { model, surface, button };
}

const zoom = async (surface: Locator) => Number(await surface.getAttribute("data-zoom"));

async function expectReset(surface: Locator) {
  await expect(surface).toHaveAttribute("data-zoom", "1");
  await expect(surface).toHaveAttribute("data-turn", "0");
}

test.describe("Preview controls", () => {
  // Without a graphics card every picture takes long, and a smaller one less so.
  test.use({ viewport: { width: 1024, height: 600 } });

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
    await openWholeNewTeam(page, "Harbor Owls");
  });

  test(
    "the keyboard turns and zooms the team without taking the browser's shortcuts",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await page.getByTestId("team-step-look").click();
      const { surface, model } = await preview(page);
      await expectReset(surface);
      const canvas = model.locator("canvas");
      await surface.focus();
      const front = await canvas.screenshot();
      await surface.press("ArrowRight");
      await expect(surface).not.toHaveAttribute("data-turn", "0");
      // Without a graphics card, one picture of the whole team takes a second or more.
      await expect
        .poll(async () => (await canvas.screenshot()).equals(front), { timeout: 20_000 })
        .toBe(false);
      await surface.press("+");
      await expect.poll(() => zoom(surface)).toBeGreaterThan(1);
      await surface.press("Home");
      await expectReset(surface);
      await expect(surface).toBeFocused();

      // The browser still owns its zoom keys and trackpad zoom gesture.
      const allowed = await surface.evaluate((element) => [
        ...[{ ctrlKey: true }, { metaKey: true }].map((modifier) =>
          element.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "+",
              ...modifier,
              bubbles: true,
              cancelable: true,
            }),
          ),
        ),
        element.dispatchEvent(
          new WheelEvent("wheel", { ctrlKey: true, deltaY: -80, bubbles: true, cancelable: true }),
        ),
      ]);
      expect(allowed).toEqual([true, true, true]);
      await expectReset(surface);
      await page.keyboard.press("Tab");
      await expect(surface).not.toBeFocused();
      // Scrolling over an unfocused picture still belongs to the page.
      const canScroll = await surface.evaluate((element) =>
        element.dispatchEvent(
          new WheelEvent("wheel", { deltaY: 80, bubbles: true, cancelable: true }),
        ),
      );
      expect(canScroll).toBe(true);
      await expectReset(surface);
    },
  );

  test("the mouse turns and zooms the team", { tag: "@desktop-only" }, async ({ page }) => {
    await page.getByTestId("team-step-look").click();
    const { surface } = await preview(page);
    const box = (await surface.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y, { steps: 3 });
    await page.mouse.up();
    await expect(surface).not.toHaveAttribute("data-turn", "0");
    await page.mouse.wheel(0, -80);
    await expect.poll(() => zoom(surface)).toBeGreaterThan(1);
    await surface.press("0");
    await expectReset(surface);
  });

  test(
    "the team's buttons choose the uniform and the face",
    { tag: "@desktop-only" },
    async ({ page }) => {
      await page.getByTestId("team-step-look").click();
      const { button, model } = await preview(page);
      await expect(button("Both")).toHaveAttribute("aria-pressed", "true");
      await button("Zoom in on face").click();
      await expect(model).toHaveAttribute("data-shot", "face");
      await expect(button("Home")).toHaveAttribute("aria-pressed", "true");
      await button("Show full uniform").click();
      await button("Road").click();
      await expect(button("Road")).toHaveAttribute("aria-pressed", "true");
      await button("Home").click();
      await expect(button("Home")).toHaveAttribute("aria-pressed", "true");
      await button("Both").click();
      await expect(button("Both")).toHaveAttribute("aria-pressed", "true");
    },
  );

  test(
    "player framing follows the edited part and leaves form keys alone",
    { tag: "@desktop-only" },
    async ({ page }) => {
      const player = await openPlayer(page);
      const { surface, button, model } = await preview(page);
      const name = player.getByTestId("custom-team-player-name-input");
      await expect(model).toHaveAttribute("data-shot", "waist");
      await expect(button("Both")).toHaveCount(0);
      await surface.press("ArrowLeft");
      const turn = await surface.getAttribute("data-turn");
      expect(Number(turn)).toBeLessThan(0);
      await surface.press("+");
      await expect.poll(() => zoom(surface)).toBeGreaterThan(1);
      await name.fill("amie Rivers");
      await name.press("ArrowLeft");
      await name.press("Home");
      await name.press("J");
      await expect(name).toHaveValue("Jamie Rivers");
      await expect(surface).toHaveAttribute("data-turn", turn!);
      await expect.poll(() => zoom(surface)).toBeGreaterThan(1);
      await button("Reset view").click();
      await expectReset(surface);
      await button("Road").click();
      await expect(button("Road")).toHaveAttribute("aria-pressed", "true");
      await button("Home").click();

      const face = page.getByTestId("player-tab-face");
      await face.click();
      await expect(model).toHaveAttribute("data-shot", "face");
      await face.press("ArrowRight");
      const hair = page.getByTestId("player-tab-hair");
      await expect(hair).toBeFocused();
      await expect(model).toHaveAttribute("data-shot", "hair");
      await hair.press("ArrowRight");
      await expect(page.getByTestId("player-tab-body")).toBeFocused();
      await expect(model).toHaveAttribute("data-shot", "whole");
      await button("Zoom in on face").click();
      await expect(model).toHaveAttribute("data-shot", "face");
      await button("Show full uniform").click();
      await expect(model).toHaveAttribute("data-shot", "whole");
      await page.getByTestId("player-tab-gear").click();
      await player.getByLabel("High socks").click();
      await expect(model).toHaveAttribute("data-shot", "legs");
      await player.getByLabel("Long sleeves").click();
      await expect(model).toHaveAttribute("data-shot", "hands");
      await page.getByTestId("player-tab-info").click();
      await expect(model).toHaveAttribute("data-shot", "waist");
      await expect(name).toHaveValue("Jamie Rivers");
    },
  );

  // Two tests, since each view alone takes most of a minute on a machine without a graphics card.
  for (const kind of ["team", "player"] as const) {
    test(
      `the ${kind} preview responds to taps on a small phone`,
      { tag: ["@mobile-only", "@chromium-only"] },
      async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 568 });
        await page.getByTestId("team-step-look").click();
        if (kind === "player") await openPlayer(page);
        const { surface, button } = await preview(page);
        // Keep the Home and Road selectors clear of both faces on short, wide previews.
        const picture = (await surface.boundingBox())!;
        const choices = page.getByRole("group", { name: "Uniform", exact: true });
        await expect(choices.getByRole("button")).toHaveCount(kind === "team" ? 3 : 2);
        for (const choice of await choices.getByRole("button").all()) {
          const box = (await choice.boundingBox())!;
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
          if (box.y + box.height > picture.y && box.y < picture.y + picture.height) {
            const left = box.x - picture.x;
            expect(left + box.width <= picture.width / 4 || left >= picture.width * 0.75).toBe(
              true,
            );
          }
        }
        await button("Turn left").tap();
        await expect(surface).not.toHaveAttribute("data-turn", "0");
        await button("Zoom in").tap();
        await expect.poll(() => zoom(surface)).toBeGreaterThan(1);
        await button("Zoom out").tap();
        await expect(surface).toHaveAttribute("data-zoom", "1");
        await button("Turn right").tap();
        await button("Zoom in").tap();
        await button("Reset view").tap();
        await expectReset(surface);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          320,
        );
        if (kind === "player") {
          // However many rows the name takes, the picture keeps its size, and so its buttons' places.
          const { height } = (await surface.boundingBox())!;
          const plate = page.getByTestId("choose-player");
          const plateHeight = (await plate.boundingBox())!.height;
          await page
            .getByTestId("custom-team-player-name-input")
            .fill("Bartholomew Featherstonehaugh");
          await expect
            .poll(async () => (await plate.boundingBox())!.height)
            .toBeGreaterThan(plateHeight);
          expect((await surface.boundingBox())!.height).toBe(height);
          await page.getByTestId("custom-team-player-done").tap();
          await expect(page.getByTestId("custom-team-lineup-section")).toBeVisible();
        }
      },
    );
  }
});
