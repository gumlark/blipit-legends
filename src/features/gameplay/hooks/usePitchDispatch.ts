import * as React from "react";

import {
  applyChoices,
  type ManagerChoices,
  throwPitch,
  useIsEngineGame,
} from "@feat/gameplay/context/engine";
import type { GameAction, State } from "@feat/gameplay/context/index";

interface PitchDispatchOptions extends ManagerChoices {
  dispatch: (action: GameAction) => void;
  currentState: Pick<State, "gameInstanceId" | "gameOver" | "pendingDecision">;
}

/**
 * Builds the function that plays on to the next pitch. Both managers and every player decide inside
 * the engine, which only has to know what the person in charge has set.
 */
export const usePitchDispatch = ({
  dispatch,
  currentState: { gameInstanceId, gameOver, pendingDecision },
  managerMode,
  strategy,
  managedTeam,
  decisionValues,
}: PitchDispatchOptions): (() => void) => {
  const hasStarted = useIsEngineGame();
  // The settings are a new object on every render; only their contents matter.
  const chosen = JSON.stringify({ managerMode, managedTeam, strategy, decisionValues });
  const choices = React.useMemo(() => JSON.parse(chosen) as ManagerChoices, [chosen]);
  // The engine is told at once, so that a question to a manager who just left goes away.
  React.useEffect(() => {
    if (hasStarted) dispatch(applyChoices(choices));
  }, [hasStarted, gameInstanceId, choices, dispatch]);

  return React.useCallback(() => {
    if (gameOver || (managerMode && pendingDecision)) return;
    dispatch(throwPitch(choices));
  }, [choices, dispatch, gameOver, managerMode, pendingDecision]);
};
