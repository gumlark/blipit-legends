import { sendEvent } from "@shared/utils/analytics";

export type SaveAction = "open" | "import" | "export";
export type SaveProblem =
  | "missing"
  | "newer"
  | "damaged"
  | "no_engine"
  | "missing_team"
  | "unreadable"
  | "other";

/** The player tried something with a save and it didn't work. */
export const reportSaveFailed = (action: SaveAction, reason: SaveProblem): void =>
  sendEvent("save_failed", { action, reason });
