import type { ManagerDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import type { HeadlessGame, HeadlessGameOptions } from "@feat/gameplay/sim/setUpGame";

/** To the worker: a game to play from its first pitch to the last out. */
export interface PlayGame {
  setup: HeadlessGameOptions["setup"];
  decisionValues: ManagerDecisionValues;
}

/** Back from the worker. Null: these teams can't play. */
export type PlayedGame = { game: HeadlessGame | null } | { failed: string };
