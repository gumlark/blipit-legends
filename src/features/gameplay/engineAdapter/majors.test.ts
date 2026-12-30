import { outOfRange, seasonTable, SeasonTally } from "@blipit/engine/testing";
import { expect, it } from "vitest";

import { majorsSchedule } from "./majorsSchedule";
import { loadGamePhysics } from "./physics";

/** Use real Rapier physics with measured players. ENGINE_GAMES also prints the comparison. */
const GAMES = Number(process.env.ENGINE_GAMES ?? 120);

it(
  "generated leagues play with the numbers of the majors",
  async () => {
    const physics = await loadGamePhysics();
    const tally = new SeasonTally();
    const fixture = majorsSchedule();
    for (let g = 0; g < GAMES; g++) {
      // No picture, so nobody has to keep where everyone was.
      tally.play({ ...fixture(g), tracks: false }, physics);
      if (g % 10 === 0) await new Promise((done) => setTimeout(done));
    }
    const league = tally.sum();
    if (process.env.ENGINE_GAMES) process.stdout.write(`${seasonTable({ league })}\n`);
    expect(outOfRange(league, GAMES >= 1000 ? 1 : 3)).toEqual([]);
  },
  60_000 + GAMES * 3000,
);
