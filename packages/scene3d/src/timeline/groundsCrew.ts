import { cosmeticFor } from "./cosmetic";

/**
 * When a home park's grounds crew drags the infield. Every park has its own habit and keeps it, so
 * that people get to know it. Most come out after the third and the sixth inning, and some in the
 * middle of the seventh, during the stretch. Anything else that wants the field in a break, or a
 * commentator who wants to mention them, can ask here.
 */

/** Halves since the game began, counted by the half that follows: 6 is after the third inning. */
export const halfOf = (inning: number, half: 0 | 1): number => inning * 2 + half - 2;

const AFTER_THIRD = 6;
const AFTER_FOURTH = 8;
const AFTER_SIXTH = 12;
const STRETCH = 13;

/** One of these for each park, as often as it is listed. */
const HABITS: readonly (readonly number[])[] = [
  [AFTER_THIRD, AFTER_SIXTH],
  [AFTER_THIRD, AFTER_SIXTH],
  [AFTER_THIRD, AFTER_SIXTH],
  [AFTER_THIRD, AFTER_SIXTH],
  [AFTER_THIRD, STRETCH],
  [AFTER_THIRD, STRETCH],
  [AFTER_FOURTH, STRETCH],
  // The middle of the third and the sixth, for the parks that go before the home side bats.
  [AFTER_THIRD - 1, AFTER_SIXTH - 1],
];

/** The breaks in which this home team's crew drags the infield, by the half that follows. */
export const dragsAt = (home: string): readonly number[] =>
  cosmeticFor(`grounds crew:${home}`).pick(HABITS);

/** Does the crew come out in the break before this half? */
export const dragsBefore = (home: string, inning: number, half: 0 | 1): boolean =>
  dragsAt(home).includes(halfOf(inning, half));

/** The latest half that began on a freshly dragged infield; the first one always does. */
export const lastDragged = (home: string, half: number): number =>
  Math.max(0, ...dragsAt(home).filter((at) => at <= half));
