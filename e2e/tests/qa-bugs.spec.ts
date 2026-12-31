/**
 * Three bugs found while playing the whole game on 2026-03-06, which no lower test covers yet:
 * the old address of the career stats, a bench player's name, and the help on short swings.
 */
import { expect, test } from "@playwright/test";

import { importTeamsFixture, resetAppState } from "../utils/helpers";

// ─── /career-stats redirects to /stats ────────────────────────────────────

test.describe("Routing — /career-stats redirects to /stats", { tag: "@desktop-only" }, () => {
  test.use({ serviceWorkers: "block" });

  test("navigating to /career-stats ends up at /stats", async ({ page }) => {
    await resetAppState(page);
    await page.goto("/career-stats");
    await expect(page).toHaveURL(/\/stats/, { timeout: 10_000 });
    await expect(page.getByTestId("career-stats-page")).toBeVisible({ timeout: 10_000 });
  });
});

// ─── Player career page shows real name for no-stats bench players ─────────

test.describe(
  "Player Career page — no raw ID for bench players with no stats (Bug 1)",
  { tag: "@desktop-only" },
  () => {
    test.use({ serviceWorkers: "block" });

    test("bench player with no game history shows real name, not raw globalPlayerId", async ({
      page,
    }) => {
      await resetAppState(page);
      // Import a team that has a bench player (e2e_bench_never_played / "B. Benchwarmer")
      // who has never appeared in a game.
      await importTeamsFixture(page, "career-stats-e2e-team-with-bench.json");

      // Navigate directly to the bench player's career page with the team context.
      // Team id: ct_e2e_career_bench, bench player id: e2e_bench_never_played
      await page.goto("/stats/ct_e2e_career_bench/players/e2e_bench_never_played");
      await expect(page.getByTestId("player-career-page")).toBeVisible({ timeout: 15_000 });

      // The page heading must show the real name "B. Benchwarmer", NOT the raw ID.
      await expect(page.getByRole("heading", { name: "B. Benchwarmer" })).toBeVisible({
        timeout: 5_000,
      });

      // The raw player ID must NOT appear anywhere as a heading.
      await expect(page.getByRole("heading", { name: "e2e_bench_never_played" })).not.toBeVisible();
    });
  },
);

// ─── Help page documents short swing ────────────────────────────────────

test.describe("Help page — short swing documented (Bug 6)", () => {
  test.use({ serviceWorkers: "block" });

  test.beforeEach(async ({ page }) => {
    await resetAppState(page);
  });

  test("Manager Mode help mentions short swing on 0-2 count", async ({ page }) => {
    await page.goto("/help/manager-mode/");
    await expect(page.getByRole("heading", { name: /Two strikes \(0-2\)/ })).toBeVisible();
  });
});
