import { expect, test } from "@playwright/test";

import { disableAnimations, loadFixture, parkGeometry, pauseGame } from "../../utils/helpers";

test(
  "Radio scorebug keeps the park fixed with Turner on first and Jones on second",
  { tag: "@every-screen" },
  async ({ page }) => {
    // A paused pitch can already show both runners taking their leads.
    // Use the settled Radio diagram for exact bag positions. Disabling
    // CSS animations alone does not stop the Director's player tracks.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await loadFixture(page, "pr-regression-inning8-save.json", "pr-regression-teams.json");
    await disableAnimations(page);
    await pauseGame(page);
    const stage = page.locator('[data-engine="new"]').getByTestId("broadcast-stage");
    await expect(stage).toHaveAttribute("data-ready", "true", { timeout: 30_000 });
    const bug = stage.getByTestId("broadcast-scorebug");
    const field = stage.getByTestId("field-view");
    const toggle = bug.getByRole("button", { name: "Show runner names" });
    await expect(bug.getByTestId("bug-inning")).toHaveText("8");
    await expect(bug.getByTestId("bug-score-0")).toHaveText("3");
    await expect(bug.getByTestId("bug-score-1")).toHaveText("4");
    await expect(bug.getByTestId("bug-count")).toHaveText("0-0");
    await expect(bug.getByTestId("bug-outs")).toHaveAttribute("data-outs", "1");
    const runners = "Yogi Turner on first, Carlos Jones on second";
    await expect(bug).toContainText(runners);
    await expect(bug.getByTestId("bug-base-1")).toHaveAttribute("data-occupied", "true");
    await expect(bug.getByTestId("bug-base-2")).toHaveAttribute("data-occupied", "true");
    await expect(bug.getByTestId("bug-base-3")).toHaveAttribute("data-occupied", "false");
    await expect(field.locator('[data-marker="runner"]')).toHaveCount(2);
    await expect(field.getByRole("img", { name: runners })).toBeVisible();
    // The two saved lineup IDs must also be on the right bags after conversion.
    for (const [base, id] of [
      ["first", "p_-1354600173_L5"], // Turner
      ["second", "p_-1354600173_L4"], // Jones
    ]) {
      const runner = field.locator(`[data-marker="runner"][data-on-base="${base}"]`);
      await expect(runner).toBeVisible();
      await expect(runner).toHaveAttribute("data-player-id", id);
    }
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page
      .locator("main")
      .first()
      .evaluate((main) => main.scrollTo(0, 0));
    const parked = await parkGeometry(field);
    const names = bug.getByTestId("bug-runners");
    await expect(names).toBeHidden();
    await expect(bug).toHaveScreenshot("scorebug-compact.png");

    if (test.info().project.use.hasTouch) await toggle.tap();
    else await toggle.press("Enter");
    await expect(names.getByRole("listitem")).toHaveText([/^1st\s*Turner$/, /^2nd\s*Jones$/]);
    await expect(names).toBeInViewport({ ratio: 1 });
    expect(await parkGeometry(field)).toEqual(parked);
    // No button may cover the end of a name.
    const [list, actions] = await Promise.all([
      names.boundingBox(),
      stage.getByTestId("broadcast-view-actions").boundingBox(),
    ]);
    expect(list!.x + list!.width <= actions!.x || list!.y + list!.height <= actions!.y).toBe(true);
    // The names extend outside the scoreboard's own bounding box.
    const a = (await bug.boundingBox())!,
      b = (await names.boundingBox())!;
    const x = Math.floor(a.x),
      y = Math.floor(a.y);
    await expect(page).toHaveScreenshot("scorebug-expanded.png", {
      clip: {
        x,
        y,
        width: Math.ceil(Math.max(a.x + a.width, b.x + b.width)) - x,
        height: Math.ceil(Math.max(a.y + a.height, b.y + b.height)) - y,
      },
    });
    await toggle.press("Escape");
    await expect(names).toBeHidden();
    await expect(toggle).toBeFocused();
    expect(await parkGeometry(field)).toEqual(parked);
  },
);
