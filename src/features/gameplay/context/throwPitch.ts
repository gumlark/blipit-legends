import type { ManagerChoices } from "./engine";
import type { GameAction } from "./gameStateTypes";

/** Plays on until the next pitch is over or a manager has to decide something. */
export const throwPitch = (payload: ManagerChoices): GameAction => ({
  type: "engine_pitch",
  payload,
});
