import type { GameAction } from "@feat/gameplay/context/gameStateTypes";

import type { Session } from "./sessionType";
import type { PackedStep } from "./stepPatch";

/** The game as it stands. Sent once, then the worker keeps up with it by itself. */
export interface TakeUp {
  id: number;
  session: Session;
}

/** Works out what comes after the game with the id `from`, and calls that game `id`. */
export interface GoOn {
  id: number;
  from: number;
  action: GameAction;
  /** It hasn't happened on the page yet, which waits for what comes of it. */
  ahead: boolean;
}

export type ToAhead = TakeUp | GoOn;

export type FromAhead =
  | { ready: true }
  /** What changed, starting from the game that it was worked out from. */
  | { id: number; step: PackedStep }
  | { failed: string };
