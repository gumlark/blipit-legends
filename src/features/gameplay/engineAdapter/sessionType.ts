import type { ClosedHalf, Running } from "@blipit/engine";
import type { NewGame } from "@feat/gameplay/context/engine";

/** A session with the internal state the adapter needs to continue play. */
export interface Session extends NewGame {
  readonly running: Running;
  /** Half innings that ended since the game was started or opened, for the keeper to store. */
  readonly closed: readonly ClosedHalf[];
}
