import { describe, expect, it } from "vitest";

import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";

describe("teams that no editor would make", () => {
  const { lineupOrder, rosterBench, rosterPitchers } = makeEngineTeams();

  it.each([
    [
      "a player twice in the lineup",
      { lineupOrder: [["A1", "A1", ...lineupOrder[0].slice(2)], lineupOrder[1]] },
    ],
    [
      "the starting pitcher on the bench",
      { rosterBench: [["A-arm1", ...rosterBench[0]], rosterBench[1]] },
    ],
    [
      "a pitcher listed twice",
      { rosterPitchers: [[...rosterPitchers[0], "A-arm2"], rosterPitchers[1]] },
    ],
    [
      "a reliever in the lineup",
      { lineupOrder: [["A-arm2", ...lineupOrder[0].slice(1)], lineupOrder[1]] },
    ],
    ["one pitcher", { rosterPitchers: [["A-arm1"], rosterPitchers[1]] }],
    ["nobody on the bench", { rosterBench: [[], rosterBench[1]] }],
  ])("play a whole game with %s", (_, payload) => {
    const game = startEngineGame(7, payload);
    game.playOut();
    expect(game.view().gameOver).toBe(true);
    expect(new Set(game.view().slotHistory![0].flat()).size).toBeGreaterThanOrEqual(9);
  });
});
