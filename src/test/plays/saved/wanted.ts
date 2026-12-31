import type { PlayEvent } from "@feat/gameplay/context/playEvents";

export interface Wanted {
  /**
   * `playGame` for a Classic game, which has no recorded positions, and `playEngineGame` for one
   * with the physics.
   */
  from: "playGame" | "playEngineGame";
  /** The games to look through, in this order. Name as few as it takes: every one is played. */
  seeds: number[];
  /** Preserve the conditions of a recorded game. Defaults to its engine seed. */
  weatherSeed?: number;
  /** Whether a play is one of these. `before` is the play before it in the same game. */
  wanted: (event: PlayEvent, before: PlayEvent | undefined) => boolean;
  /** How many to keep. */
  count: number;
  /** How many plays before it to keep with it, for what everyone was doing until then. */
  leadUp?: number;
  /** How many plays after it to keep with it. */
  followUp?: number;
  /** Keep the lists of all earlier plays, outs and pitches, for a test that reads them. */
  history?: boolean;
}

export type Catalog = Record<string, Wanted>;

/** Pitches that ended this way, and not the game with them. */
export const ending =
  (result: string) =>
  (event: PlayEvent): boolean =>
    event.kind === "pitch" && event.result === result && !event.endsGame;
