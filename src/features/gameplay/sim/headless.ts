/**
 * Plays a whole game without a screen, for the league games a player skips.
 *
 * This file is the boundary between league code and the gameplay engine: league code imports
 * from here, never from @feat/gameplay/context/*.
 *
 * It uses the reducer and pitch handler of a game on screen, so a game that is skipped ends
 * exactly like the same game (teams, starters, seed) being watched.
 */
import type { GameAction, State } from "@feat/gameplay/context/index";
import { getDefaultDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import reducer from "@feat/gameplay/context/reducer";
import { createPitchHandler } from "@feat/gameplay/hooks/usePitchDispatch";
import { getRngState } from "@shared/utils/rng";

import {
  type HeadlessGame,
  type HeadlessGameOptions,
  MAX_PITCHES,
  setUpGame,
  withOwnRandomness,
} from "./setUpGame";

export type { HeadlessGame, HeadlessGameOptions } from "./setUpGame";
export { MAX_PITCHES, setUpGame, withOwnRandomness } from "./setUpGame";
export type { GameSummary } from "./summarizeGame";
export { countInnings, summarizeGame } from "./summarizeGame";

const reduce = reducer(() => {});

const playToTheEnd = ({ setup, pitcherRoles }: HeadlessGameOptions): State => {
  let state = setUpGame(setup);
  const decisionValues = getDefaultDecisionValues();

  for (let pitch = 0; !state.gameOver; pitch++) {
    if (pitch >= MAX_PITCHES) {
      throw new Error(`The game with seed ${setup.seed} did not end after ${MAX_PITCHES} pitches`);
    }
    // React applies the actions of a pitch only after the pitch handler has run. Applying them
    // sooner would draw random numbers in another order and give another game.
    const actions: GameAction[] = [];
    createPitchHandler({
      dispatch: (action) => actions.push(action),
      currentState: state,
      managerMode: false,
      strategy: "balanced",
      managedTeam: 0,
      skipDecision: false,
      allTeamPitcherRoles: pitcherRoles,
      decisionValues,
    })();
    state = actions.reduce(reduce, state);
  }
  return state;
};

/** Plays the game described by `setup` from its seed to the last out. Synchronous. */
export const runHeadlessGameSim = (options: HeadlessGameOptions): HeadlessGame =>
  withOwnRandomness(options.setup.seed, () => ({
    finalState: playToTheEnd(options),
    rngState: getRngState(),
  }));
