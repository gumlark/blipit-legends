import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { savedPlays } from "@test/plays/saved/savedPlays";
import chases from "@test/plays/short-chases-34.json";

import { checkShortChases, inspectShortChases } from "./shortChase.testHelper";

it("keeps fielders on their feet through five pickups and a recovery in game 1", async () => {
  await loadGameEngine();
  const plays = savedPlays(chases);
  expect(plays.map(({ seed, event }) => [seed, event.seq])).toEqual([
    [1, 4],
    [1, 116],
    [1, 249],
    [1, 323],
    [1, 349],
    [1, 351],
  ]);
  // The first baseman had already handled the ball before chasing it down.
  const counts = plays.map(({ event }) => inspectShortChases(1, [event]));
  expect(counts[0]?.loose).toBeGreaterThanOrEqual(1);
  const pickups = counts.slice(1);
  expect(pickups.reduce((sum, play) => sum + play.first, 0)).toBeGreaterThanOrEqual(5);
  for (const play of pickups) expect(play.first).toBeGreaterThanOrEqual(1);
}, 60_000);

it("checks short chases and ground-ball turns throughout the current game 1", async () => {
  expect.hasAssertions();
  await checkShortChases(1);
}, 60_000);
