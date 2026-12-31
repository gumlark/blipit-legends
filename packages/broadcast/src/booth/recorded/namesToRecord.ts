/**
 * Last names that the game gives its players and the announcers have not recorded yet. Take a name
 * out in the change that brings its recordings: coverage.integration.test.ts fails for a name that is missing
 * here, and for one that is here although it has been recorded.
 */
export const NAMES_TO_RECORD: readonly string[] = ["Parker", "Sherwood", "Weaver", "Ziegler"];
