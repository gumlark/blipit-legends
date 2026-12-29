import type { GameAction, State } from "./gameStateTypes";
import { handleLifecycleAction } from "./handlers/lifecycle";
import { handleSetupAction } from "./handlers/setup";

/** What happens around a game: its teams are set, it is opened, or it makes way for another. */
export const SESSION_ACTIONS = ["reset", "setTeams", "restore_game"];

/** Prepares the state in which a game starts or is shown again. The engine plays it from there. */
export const reduceSession = (state: State, action: GameAction): State =>
  handleLifecycleAction(state, action) ?? handleSetupAction(state, action) ?? state;
