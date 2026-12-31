import { expect, test } from "@playwright/test";

import { importTeamsFixture, resetAppState } from "../utils/helpers";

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
