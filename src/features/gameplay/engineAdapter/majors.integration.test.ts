import type { Ratings, Setup } from "@blipit/engine";
import { outOfRange, seasonTable, SeasonTally } from "@blipit/engine/testing";
import { describe, expect, it } from "vitest";

import { majorsSchedule } from "./majorsSchedule";
import { loadGamePhysics } from "./physics";

/**
 * The engine's `testing/majors.integration.test.ts` holds many games to the numbers of the majors,
 * with ratings around zero and the engine's own flight of the ball. Left for the app to check is
 * that the leagues it makes have such ratings, and that games with Rapier don't stray. The games
 * here can only show a large slip: `ENGINE_GAMES=1500` or `scripts/engine/balance.ts` measure closely,
 * and `ENGINE_GAMES` also prints the comparison.
 */
const GAMES = Number(process.env.ENGINE_GAMES ?? 24);
/** Three leagues of 40 games. A few games come from all of them. */
const SCHEDULE = 120;
const APART = Math.max(1, Math.floor(SCHEDULE / GAMES));

describe("generated leagues", () => {
  const fixture = majorsSchedule();
  // One round of eight games has every team once at home and once away.
  const setups = [0, 40, 80].flatMap((league) =>
    Array.from({ length: 8 }, (_, game) => fixture(league + game)),
  );
  const hitters = (setup: Setup) =>
    setup.teams.flatMap(({ lineup, players }) => lineup.map(({ id }) => players[id]));
  const arms = (setup: Setup) =>
    setup.teams.flatMap(({ startingPitcher, bullpen, players }) =>
      [startingPitcher, ...bullpen].map((id) => players[id]),
    );

  it.each([
    ["contact", hitters],
    ["power", hitters],
    ["speed", hitters],
    ["fielding", hitters],
    ["velocity", arms],
    ["control", arms],
    ["movement", arms],
    ["stamina", arms],
  ] as const)("have a %s around the engine's average", (rating: keyof Ratings, who) => {
    const values = setups.flatMap(who).map(({ ratings }) => ratings[rating]);
    const average = values.reduce((sum, value) => sum + value, 0) / values.length;
    const spread = Math.sqrt(
      values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length,
    );
    expect(Math.abs(average)).toBeLessThan(1.5);
    // Somebody is better than somebody else, but no more so than in the engine's games.
    expect(spread).toBeGreaterThan(1);
    expect(spread).toBeLessThan(4);
  });

  it(
    "play with the numbers of the majors in Rapier",
    async () => {
      const physics = await loadGamePhysics();
      const tally = new SeasonTally();
      for (let g = 0; g < GAMES; g++) {
        // No picture, so nobody has to keep where everyone was.
        tally.play({ ...fixture(g * APART), tracks: false }, physics);
        await new Promise((done) => setTimeout(done));
      }
      const league = tally.sum();
      if (process.env.ENGINE_GAMES) process.stdout.write(`${seasonTable({ league })}\n`);
      expect(outOfRange(league, GAMES >= 1000 ? 1 : 3)).toEqual([]);
    },
    60_000 + GAMES * 3000,
  );
});
