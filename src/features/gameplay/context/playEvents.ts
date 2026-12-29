import type { BattedBallRecord } from "./ballInPlay";
import type { PlayEvent, PlayEventBase, SubstitutionEvent } from "./playEventTypes";

export type * from "./playEventTypes";

/*
 * Structured, typed facts about what the engine just did, so that presentation layers (3D
 * broadcast, booth, crowd, organ) can illustrate an outcome without re-deciding it. They are made
 * in engineAdapter/playEvents.ts from the engine's own events, never from play-by-play text.
 */

export const isSubstitution = (event: PlayEvent): event is SubstitutionEvent =>
  event.kind === "pitching_change" ||
  event.kind === "pinch_hitter" ||
  event.kind === "pinch_runner";

/** The engine's own account of a ball in play, or null for a bunt or an older save. */
export const battedBallOf = ({
  before,
  after,
}: Pick<PlayEventBase, "before" | "after">): BattedBallRecord | null =>
  after.lastBattedBall && after.lastBattedBall !== before.lastBattedBall
    ? after.lastBattedBall
    : null;

/** How many recent events stay available to presentation consumers. */
export const PLAY_EVENT_BUFFER = 64;
