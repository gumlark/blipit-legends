/**
 * What the demo teams have to say about every player, so that nothing is left to be drawn, and what
 * has to stay as it was in 1.4. `demoTeams.integration.test.ts` compares all that is saved of them.
 */
import { parseLook, playerLooks, shirtNumbers } from "@blipit/league";
import { demoRoster } from "@feat/customTeams/generation/demoRoster";
import { DEMO_TEAMS } from "@feat/customTeams/generation/demoTeams";
import { expect, it } from "vitest";

import type { PlayerRecord, TeamPlayer } from "@storage/types";
import { oldDemoTeams } from "@test/helpers/demoTeams";

const everyone = ({ lineup, bench, pitchers }: ReturnType<typeof demoRoster>): TeamPlayer[] => [
  ...lineup,
  ...bench,
  ...pitchers,
];

it("leaves nothing about a demo player to be drawn", () => {
  for (const def of DEMO_TEAMS) {
    const { lineup, bench, pitchers } = demoRoster(def);
    const players = everyone({ lineup, bench, pitchers });
    const looks = playerLooks(def.demoId, { hitters: [...lineup, ...bench], pitchers });
    const numbers = shirtNumbers(def.demoId, players);
    for (const player of players) {
      expect(parseLook(player.look), player.name).toEqual(player.look);
      expect(looks.get(player.id), player.name).toEqual(player.look);
      expect(numbers.get(player.id), player.name).toBe(player.jerseyNumber);
      expect((player.batting ?? player.pitching)!.fielding, player.name).toBeTypeOf("number");
      if (player.role === "batter") expect(player.throwingHand, player.name).toMatch(/^[LR]$/);
    }
    expect(Object.keys(def.looks).sort()).toEqual(players.map(({ name }) => name).sort());
  }
});

it("keeps the look, number, ratings and hands that the first 17 of each team had in 1.4", () => {
  const now = new Map(DEMO_TEAMS.flatMap((def) => everyone(demoRoster(def))).map((p) => [p.id, p]));
  // Hair and beards came later.
  const facts = ({ name, handedness, jerseyNumber, look, batting, pitching }: TeamPlayer) => ({
    ...{ name, handedness, jerseyNumber },
    look: { ...look, features: undefined, groomed: undefined },
    ratings: { ...(batting ?? pitching), fielding: undefined },
  });
  const old: PlayerRecord[] = oldDemoTeams().players;
  expect(old).toHaveLength(2 * 17);
  for (const player of old) expect(facts(now.get(player.id)!)).toEqual(facts(player as TeamPlayer));
});
