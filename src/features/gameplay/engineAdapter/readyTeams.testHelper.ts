import type { State } from "@feat/gameplay/context/gameStateTypes";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import reducer from "@feat/gameplay/context/reducer";

import { makeEngineTeams } from "@test/helpers/engine";

/** What the screens show before the first pitch between the usual two teams. No engine plays it. */
export const readyView = (): State =>
  reducer(() => {})(createFreshGameState(["A", "B"]), {
    type: "setTeams",
    payload: makeEngineTeams(),
  });
