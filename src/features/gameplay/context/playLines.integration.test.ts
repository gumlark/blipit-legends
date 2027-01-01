import type { State } from "@feat/gameplay/context/index";
import { playLinesOf } from "@feat/gameplay/context/playLines";
import { describe, expect, it } from "vitest";

import { makeMatchupState, playGame } from "@test/helpers/broadcast";
import { makeEngineTeams, startEngineGame } from "@test/helpers/engine";

const tally = (game: State) => {
  const runs = [0, 0];
  for (const line of playLinesOf(game)) runs[line.half] += line.runs;
  return runs;
};

/** Two teams of generated players only: the usual matchup has a bench of people without names. */
const namedMatchup = () => makeMatchupState(undefined, undefined, { reserves: 0, relievers: 0 });

/** Lines about somebody by number, or worse. */
const nameless = (game: State) =>
  playLinesOf(game).filter(({ text }) => /undefined|A player|Batter \d/.test(text));

describe("play-by-play lines of whole games", () => {
  it("accounts for every run in snapshot fixtures and full sessions", () => {
    for (let seed = 1; seed <= 3; seed++) {
      const { final } = playGame(seed, namedMatchup());
      expect(tally(final), `snapshot fixture, ${seed}`).toEqual(final.score);
      expect(nameless(final)).toEqual([]);

      const game = startEngineGame(seed, makeEngineTeams());
      while (!game.view().gameOver) game.pitch();
      expect(tally(game.view()), `engine, ${seed}`).toEqual(game.view().score);
      expect(nameless(game.view())).toEqual([]);
    }
  });
});
