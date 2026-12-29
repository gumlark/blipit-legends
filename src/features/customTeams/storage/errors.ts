/**
 * Custom error types for the custom team storage layer.
 */

/**
 * Thrown when a write is attempted on a team that is currently enrolled in an
 * active league season. Use a sanctioned write context to bypass this guard.
 */
export class CustomTeamLockedError extends Error {
  constructor(readonly teamId: string) {
    super("This team is playing in a league right now. Finish or abandon that season first.");
    this.name = "CustomTeamLockedError";
  }
}

/** Thrown when a team that has played is to be erased. It can be hidden instead. */
export class CustomTeamHasHistoryError extends Error {
  constructor(readonly teamId: string) {
    super("This team has played, so it can’t be deleted. You can hide it instead.");
    this.name = "CustomTeamHasHistoryError";
  }
}

/** Thrown when a team to change is no longer there, for example because another tab deleted it. */
export class CustomTeamGoneError extends Error {
  constructor(readonly teamId: string) {
    super("This team isn\u2019t there any more. It may have been deleted in another tab.");
    this.name = "CustomTeamGoneError";
  }
}
