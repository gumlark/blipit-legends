import { expect, test } from "@playwright/test";

import {
  importDecision,
  openClassicPanel,
  parkGeometry,
  pauseGame,
  preferClassic,
  resetAppState,
  startGameViaPlayBall,
} from "../utils/helpers";

/** New users with small phones saw a game without its field: the controls had taken all the room. */
test.describe("Radio with field on a small phone", { tag: "@desktop-only" }, () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });

  test("a long runner name clears the decision and More in landscape", async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    const surname = "Featherstonehaugh-Villanueva";
    await importDecision(page, "pinch hitter", {
      prepareTeams: () => preferClassic(page),
      editState: (state) => {
        const [away] = state.playerOverrides as Record<string, { nickname: string }>[];
        away.vis_b0.nickname = `A. ${surname}`;
      },
    });
    const stage = page.getByTestId("broadcast-stage");
    const question = stage.getByRole("group", { name: "Manager decision" });
    await expect(question).toBeVisible({ timeout: 30_000 });
    await pauseGame(page);
    const bases = stage.getByRole("button", { name: "Show runner names" });
    await bases.tap();
    const names = stage.getByTestId("bug-runners");
    await expect(names).toContainText(surname);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const runnerBottom = async () => {
      await expect(names).toBeInViewport({ ratio: 1 });
      const runner = names.getByText(surname, { exact: true });
      await expect(runner).toBeInViewport({ ratio: 1 });
      expect(await runner.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      const bounds = (await names.boundingBox())!;
      return bounds.y + bounds.height;
    };
    expect(await runnerBottom()).toBeLessThanOrEqual((await question.boundingBox())!.y);
    const more = stage.getByRole("button", { name: "More", exact: true });
    await more.press("Enter");
    const close = stage.getByRole("button", { name: "Close more" });
    await expect(close).toBeFocused();
    await expect(question).toBeHidden();
    await expect(close).toBeInViewport({ ratio: 1 });
    // canReach centers the control by scrolling the page, moving the top
    // of the scoreboard out of view. Check the actual unscrolled layout.
    const closeOnTop = () =>
      close.evaluate((button) => {
        const { x, y, width, height } = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      });
    await expect.poll(closeOnTop).toBe(true);
    expect(await runnerBottom()).toBeLessThanOrEqual((await close.boundingBox())!.y);
    await page.keyboard.press("Escape");
    await expect(more).toBeFocused();
    await expect(question).toBeVisible();
    await bases.press("Escape");
    await expect(bases).toBeFocused();
    await expect(names).toBeHidden();
  });

  test("a Radio introduction leaves the count, field and playback controls visible", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript(() => {
      localStorage.setItem("gameView", JSON.stringify("classic"));
      localStorage.setItem(
        "broadcastSettings",
        JSON.stringify({ captions: true, pacing: "realistic" }),
      );
    });
    await page.goto("/");
    await page.getByTestId("home-new-game-button").click();
    await page.getByTestId("seed-input").fill("37");
    await page.getByTestId("play-ball-button").click();
    const caption = page.getByTestId("classic-caption");
    await expect(caption).toBeVisible({ timeout: 30_000 });
    const count = page.getByTestId("bug-count");
    const diagram = page.getByTestId("field-view");
    const toolbar = page.getByTestId("broadcast-transport");
    const fold = page.getByTestId("game-details");
    await expect(count).toBeVisible();
    await expect(fold).not.toHaveAttribute("open");
    await expect(page.getByTestId("score-table")).toBeHidden();

    // One frame must fit the play, its caption and the controls without scrolling.
    const rows = [count, diagram, caption, toolbar];
    for (const row of rows) await expect(row).toBeInViewport({ ratio: 1 });
    const [situation, field, line, controls] = await Promise.all(
      rows.map(async (row) => (await row.boundingBox())!),
    );
    expect(situation.y + situation.height).toBeLessThanOrEqual(field.y);
    expect(field.height).toBeGreaterThan(130);
    expect(field.y + field.height).toBeLessThanOrEqual(line.y);
    expect(line.y + line.height).toBeLessThanOrEqual(controls.y);
    expect(controls.y + controls.height).toBeLessThanOrEqual((await fold.boundingBox())!.y);
    await expect(diagram.locator('[data-detail="home"]')).toBeInViewport({ ratio: 1 });

    const geometry = () => parkGeometry(diagram);
    const duringCall = await geometry();
    await toolbar.getByRole("button", { name: /^pause/i }).press("Enter");
    await toolbar.getByRole("button", { name: "Broadcast settings" }).tap();
    await page.getByRole("checkbox", { name: "Captions", exact: true }).uncheck();
    await page.getByRole("button", { name: "Close broadcast settings" }).tap();
    await expect(caption).toBeHidden();
    await expect.poll(geometry).toEqual(duringCall);

    const key = diagram.getByRole("button", { name: "Field key" });
    await expect(key).toBeInViewport({ ratio: 1 });
    await key.tap();
    const guide = page.getByRole("dialog", { name: "Field key" });
    await expect(guide.getByRole("combobox", { name: "Find on field" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guide).toBeHidden();
    await expect(key).toBeFocused();

    await key.press("Enter");
    await guide.getByRole("combobox").selectOption({ index: 1 });
    await guide.getByRole("button", { name: "Show on field" }).press("Enter");
    await expect(diagram.locator("[data-selected]")).toHaveCount(1);
    expect(await geometry()).toEqual(duringCall);
    await page.keyboard.press("Escape");
    await expect(key).toBeFocused();
    expect(await geometry()).toEqual(duringCall);

    // At the equivalent of 200% zoom on a 1280 × 830 window, the stats
    // must scroll after the controls, clear of home plate.
    await page.setViewportSize({ width: 640, height: 415 });
    await expect(diagram.locator('[data-detail="home"]')).toBeInViewport({ ratio: 1 });
    await expect(toolbar).toBeInViewport({ ratio: 1 });
    const bar = (await toolbar.boundingBox())!;
    expect(bar.y + bar.height).toBeLessThanOrEqual(
      (await page.getByTestId("log-panel").boundingBox())!.y,
    );
    const summary = fold.locator("> summary");
    await summary.press("Enter");
    await expect(fold.getByTestId("score-table")).toBeVisible();
    await expect(fold.getByTestId("player-stats-panel")).toBeVisible();
    await summary.press("Space");
    await expect(fold).not.toHaveAttribute("open");
  });

  test("full screen keeps one view switcher in More and returns it to the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Use the same full-window fallback as phones without native full screen.
    await page.addInitScript(() => {
      Object.assign(Element.prototype, { requestFullscreen: undefined });
    });
    await startGameViaPlayBall(page, { seed: "fullscreen37" });
    const stage = page.getByTestId("broadcast-stage");
    const picker = page.getByTestId("view-switcher");
    await expect(stage.getByTestId("field-view")).toBeVisible();
    await stage.getByRole("button", { name: "Full screen", exact: true }).tap();
    await expect(stage.getByRole("button", { name: "Exit full screen" })).toBeVisible();
    await stage.getByRole("button", { name: "More", exact: true }).tap();
    await expect(picker).toHaveCount(1);
    await expect(
      stage.getByTestId("view-switcher").getByRole("checkbox", { name: "Show field" }),
    ).toBeChecked();
    await stage.getByRole("button", { name: "Close more", exact: true }).tap();
    await stage.getByRole("button", { name: "Exit full screen" }).tap();
    await expect(picker).toHaveCount(1);
    await expect(stage.getByTestId("view-switcher")).toHaveCount(0);
    await expect(picker.getByRole("checkbox", { name: "Show field" })).toBeChecked();
  });

  test("Manager Mode leaves the field and the pause button in view", async ({ page }) => {
    await resetAppState(page);
    await startGameViaPlayBall(page, { seed: "smallphone1", managedTeam: "0" });

    const box = async (testId: string) => (await page.getByTestId(testId).boundingBox())!;
    const stats = await box("log-panel");
    const field = await box("field-view");
    expect(field.height).toBeGreaterThan(130);
    expect(field.y + field.height).toBeLessThanOrEqual(stats.y);
    const pause = (await page.getByRole("button", { name: /^pause/i }).boundingBox())!;
    expect(pause.width).toBeGreaterThanOrEqual(44);
    expect(pause.height).toBeGreaterThanOrEqual(44);
    expect(pause.y).toBeGreaterThanOrEqual(field.y + field.height);
    expect(pause.y + pause.height).toBeLessThanOrEqual(stats.y);

    // Everything below can still be scrolled to.
    await openClassicPanel(page);
    await expect(page.getByTestId("strategy-button")).toBeAttached();
    const tuning = page.getByTestId("manager-decision-tuning-toggle");
    await tuning.scrollIntoViewIfNeeded();
    await tuning.click();
  });

  test("Play Ball fits the screen and stays clear of the header", async ({ page }) => {
    await resetAppState(page);
    await page.goto("/exhibition/new");
    const play = page.getByTestId("play-ball-button");
    await expect(play).toBeInViewport({ ratio: 1 });
    const seed = page.getByTestId("seed-input");
    await expect(seed).toBeInViewport({ ratio: 1 });
    const field = (await seed.boundingBox())!;
    expect(field.y + field.height).toBeLessThanOrEqual((await play.boundingBox())!.y);
    const header = (await page.getByTestId("global-header").boundingBox())!;
    expect((await play.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  });
});
