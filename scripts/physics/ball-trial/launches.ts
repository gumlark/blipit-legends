/** Balls that were really hit in simulated games, so that a trial isn't about a few picked ones. */
import type { Launch } from "@blipit/engine";
import { SeasonTally, testSetup } from "@blipit/engine/testing";

import { loadGamePhysics } from "../../../src/features/gameplay/engineAdapter/physics";

export const realLaunches = async (games: number): Promise<Launch[]> => {
  const physics = await loadGamePhysics();
  const tally = new SeasonTally();
  const launches: Launch[] = [];
  for (let seed = 9001; seed < 9001 + games; seed++)
    for (const half of tally.play(testSetup(seed), physics).closed)
      for (const event of half.events)
        if (event.type === "contact" && event.launch.spin) launches.push(event.launch);
  return launches;
};
