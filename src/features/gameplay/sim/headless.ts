/**
 * What it takes to play a whole game without a screen, for the league games a player skips. The
 * playing itself is in engineAdapter/headless.ts, which loads the engine.
 */
import type { State } from "@feat/gameplay/context/index";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import { reduceSession } from "@feat/gameplay/context/reducer";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import { getRngState, getSeed, reinitSeed, restoreRng, restoreSeed } from "@shared/utils/rng";

import type { ExhibitionGameSetup } from "@storage/types";

export type { GameSummary } from "./summarizeGame";
export { countInnings, summarizeGame } from "./summarizeGame";

/** Far more pitches than any real game needs; a normal game takes about 300. */
export const MAX_PITCHES = 5000;

export interface HeadlessGameOptions {
  setup: ExhibitionGameSetup & { seed: string };
}

/** The state of the game before its first pitch. */
export const setUpGame = (setup: HeadlessGameOptions["setup"]): State =>
  reduceSession(createFreshGameState([setup.awayTeam, setup.homeTeam]), {
    type: "setTeams",
    payload: buildSetTeamsPayload(setup),
  });

/** Plays with the seed and puts the shared PRNG back, so that a game on screen isn't disturbed. */
export const withOwnRandomness = <T>(seed: string, play: () => T): T => {
  const seedBefore = getSeed();
  const rngBefore = getRngState();
  reinitSeed(seed);
  try {
    return play();
  } finally {
    if (seedBefore !== null) restoreSeed(seedBefore.toString(36));
    if (rngBefore !== null) restoreRng(rngBefore);
  }
};
