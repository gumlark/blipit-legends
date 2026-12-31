import { expect, test } from "@playwright/test";

import {
  loadFixture,
  openClassicPanel,
  resetAppState,
  showEveryPitch,
  startGameViaPlayBall,
} from "../utils/helpers";

/** The Decision Tuning panel, and what is left of the defensive shift in old saves and settings. */
test.describe("Manager Mode, Decision Tuning panel", () => {
  test("an old shift prompt is gone, explanations open one at a time, and reset asks first", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("__blip_ab_decision_variant", "a"));
    await resetAppState(page);
    // The save waits on the question about a shift, which the game no longer asks.
    await loadFixture(page, "pending-decision.json");
    await openClassicPanel(page);
    await expect(page.getByTestId("manager-mode-toggle")).toBeChecked();
    await showEveryPitch(page);
    await expect(page.getByText("Shift the infield?")).toHaveCount(0);
    await expect(page.getByTestId("play-by-play-log")).toContainText(
      /ball 1|strike 1|out|single|base hit|double|triple|home run|foul/i,
      { timeout: 30_000 },
    );
    await expect(page.getByTestId("play-by-play-log")).not.toContainText("Defensive shift on");
    const toggle = page.getByTestId("manager-decision-tuning-toggle");
    if (!(await toggle.isVisible())) await openClassicPanel(page);
    await toggle.click();

    // TouchTooltip triggers now use a short generic aria-label ("More info"),
    // so we scope each one within its corresponding setting row label and
    // pick the adjacent ⓘ button.
    const tuningPanel = page.getByTestId("manager-decision-tuning-panel");
    const stealTooltip = tuningPanel
      .locator("label", { hasText: "Steal offer threshold" })
      .getByRole("button", { name: "More info" });
    const buntTooltip = tuningPanel
      .locator("label", { hasText: "Sacrifice bunt" })
      .getByRole("button", { name: "More info" });

    await expect(stealTooltip).toBeVisible();
    await expect(buntTooltip).toBeVisible();

    /**
     * Park the mouse cursor at (0, 0) so the desktop `:hover` CSS rule on the
     * tooltip Bubble (see `src/shared/components/TouchTooltip/styles.ts`) does
     * not keep a popover visible after we click-to-toggle the trigger on a
     * hover-capable device. Required only for desktop / tablet projects;
     * mobile projects have no hover state, so this is a no-op there.
     */
    const moveCursorAwayToClearHover = () => page.mouse.move(0, 0);

    // ── Initial state ──────────────────────────────────────────────────────
    await moveCursorAwayToClearHover();
    await expect(stealTooltip).toHaveAttribute("aria-expanded", "false");
    await expect(buntTooltip).toHaveAttribute("aria-expanded", "false");

    // The Bubble (`role="tooltip"`) is always in the DOM (CSS-controlled
    // visibility).  Assert that no tooltip popover is currently visible to
    // the user.
    await expect(page.getByRole("tooltip").filter({ visible: true })).toHaveCount(0);

    // ── Tap to open the steal tooltip ──────────────────────────────────────
    await stealTooltip.click();
    await expect(stealTooltip).toHaveAttribute("aria-expanded", "true");

    // The bubble for the just-clicked tooltip should be visible (via $open
    // state, independent of hover).
    await expect(stealTooltip.locator("xpath=following-sibling::*[@role='tooltip']")).toBeVisible();

    // A visible tooltip popover should now exist with the steal-related text.
    const visibleTooltips = page.getByRole("tooltip").filter({ visible: true });
    await expect(visibleTooltips).toHaveCount(1);
    await expect(visibleTooltips.first()).toContainText(/steal/i);

    // ── Tap again to close ─────────────────────────────────────────────────
    await stealTooltip.click();
    await moveCursorAwayToClearHover();
    await expect(stealTooltip).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("tooltip").filter({ visible: true })).toHaveCount(0);

    // ── Open the steal tooltip, then open the bunt one — steal should close ─
    await stealTooltip.click();
    await expect(stealTooltip).toHaveAttribute("aria-expanded", "true");

    await buntTooltip.click();
    await moveCursorAwayToClearHover();
    await expect(buntTooltip).toHaveAttribute("aria-expanded", "true");
    await expect(stealTooltip).toHaveAttribute("aria-expanded", "false");

    // Only the bunt tooltip's bubble should be visible.
    const onlyBubble = page.getByRole("tooltip").filter({ visible: true });
    await expect(onlyBubble).toHaveCount(1);
    await expect(onlyBubble.first()).toContainText(/sacrifice bunt/i);

    const slider = page.getByTestId("manager-steal-min-pct-slider");
    const sliderValue = page.getByTestId("manager-steal-min-pct-value");
    const stealToggle = page.getByTestId("steal-enabled-toggle");
    const resetButton = page.getByTestId("manager-decision-tuning-reset");

    // ── Mutate state away from defaults ────────────────────────────────────
    // Range inputs respond to `.fill()` with the desired numeric value.
    await slider.fill("80");
    await expect(sliderValue).toHaveText("80%");

    await expect(stealToggle).toBeChecked();
    await stealToggle.uncheck();
    await expect(stealToggle).not.toBeChecked();

    // ── Reset and verify defaults restored ─────────────────────────────────
    // The reset flow is two-step: first click opens a confirmation row, then
    // the user must confirm with "Yes, reset" to prevent accidental resets.
    await resetButton.click();
    await page.getByTestId("manager-decision-tuning-reset-cancel").click();
    await expect(slider).toHaveValue("80");
    await resetButton.click();
    const confirmButton = page.getByTestId("manager-decision-tuning-reset-confirm");
    await expect(confirmButton).toBeVisible();
    await confirmButton.click();

    // Default `stealMinOfferPct` is 72 (see DEFAULT_MANAGER_DECISION_VALUES).
    // usehooks-ts useLocalStorage writes to localStorage and fires a storage
    // event that React processes asynchronously, so allow up to 5 s for the
    // re-render to complete on slow CI/WebKit runners.
    await expect(sliderValue).toHaveText("72%", { timeout: 5_000 });
    await expect(slider).toHaveValue("72", { timeout: 5_000 });
    await expect(stealToggle).toBeChecked({ timeout: 5_000 });
    await expect(page.getByTestId("bunt-enabled-toggle")).toBeChecked();
  });

  test(
    "an old shift setting is ignored, and variant b starts without bunts",
    {
      tag: "@desktop-only",
    },
    async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem("__blip_ab_decision_variant", "b");
        if (!localStorage.getItem("managerDecisionValues"))
          localStorage.setItem(
            "managerDecisionValues",
            JSON.stringify({ defensiveShiftEnabled: true }),
          );
      });
      await startGameViaPlayBall(page, {
        seed: "asked",
        pacing: "fast",
        managedTeam: "1",
        teamsFixture: "full-squad-teams.json",
      });
      await openClassicPanel(page);
      await expect(page.getByTestId("manager-mode-toggle")).toBeChecked();
      await showEveryPitch(page);
      const log = page.getByTestId("play-by-play-log");
      await expect(log).toContainText(/\d+ degrees, .*wind/);
      // Wait for either the first pitch after the weather or the old prompt, before it can time out.
      const firstPitch = log.locator('[data-log-index="1"]');
      const question = page.getByTestId("manager-decision-panel");
      await expect(firstPitch.or(question)).toBeVisible({ timeout: 15_000 });
      await expect(question).toHaveCount(0, { timeout: 1_000 });
      await expect(firstPitch).toBeVisible();

      await page.getByTestId("manager-decision-tuning-toggle").click();
      await expect(page.getByTestId("ibb-enabled-toggle")).toBeVisible();
      await expect(page.getByTestId("defensive-shift-enabled-toggle")).toHaveCount(0);
      await page.getByTestId("manager-decision-tuning-reset").click();
      await page.getByTestId("manager-decision-tuning-reset-confirm").click();
      await expect(page.getByTestId("bunt-enabled-toggle")).not.toBeChecked();
    },
  );
});
