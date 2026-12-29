/** The start of a game without a screen. A worker uses it too, so nothing here may need the page. */
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import reducer from "@feat/gameplay/context/reducer";
import type { PitchHandlerOptions } from "@feat/gameplay/hooks/usePitchDispatch";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import { getRngState, getSeed, reinitSeed, restoreRng, restoreSeed } from "@shared/utils/rng";

import type { ExhibitionGameSetup } from "@storage/types";

/** Far more pitches than any real game needs; a normal game takes about 300. */
export const MAX_PITCHES = 5000;

export interface HeadlessGameOptions {
  setup: ExhibitionGameSetup & { seed: string };
  /** SP/RP roles by player id, [away, home], for the AI's pitching changes. */
  pitcherRoles: PitchHandlerOptions["allTeamPitcherRoles"];
}

export interface HeadlessGame {
  finalState: State;
  /** PRNG position after the last pitch. Sessions use keyed draws and return null. */
  rngState: number | null;
}

const reduce = reducer(() => {});

/** The state of the game before its first pitch. */
export const setUpGame = (setup: HeadlessGameOptions["setup"]): State =>
  reduce(createFreshGameState([setup.awayTeam, setup.homeTeam]), {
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
