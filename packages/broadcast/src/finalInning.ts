import type { State } from "@feat/gameplay/context/index";

/** The simulator advances the inning before ending a game that finishes on the third out. */
export const finalInning = (state: State): number =>
  state.gameOver && state.atBat === 0 ? state.inning - 1 : state.inning;
