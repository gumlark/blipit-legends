import type { BattedBallType } from "../pitchSimulation";
import type { BaseNumber, FieldPosition } from "./field";

export interface FielderRef {
  position: FieldPosition;
  playerId: string;
}

/** How hard the fielder had to work for the ball. */
export type Effort = "routine" | "running" | "dive" | "leap";

export type PlayOutcome =
  | "home_run"
  | "hit"
  | "fly_out"
  | "ground_out"
  | "double_play"
  | "fielders_choice"
  | "reached_on_error";

export type ErrorKind = "bobble" | "throw" | "drop";

export interface PlayError extends FielderRef {
  kind: ErrorKind;
}

export interface RunnerMove {
  id: string | null;
  /** 0 is home plate. */
  from: 0 | 1 | 2 | 3;
  /** 4 is a run. A runner who holds has `to` equal to `from`. */
  to: BaseNumber | "out";
}

/**
 * What happened on the most recent ball in play, for anything that shows it.
 * Only the latest one is kept, and the numbers are rounded, so saves stay small.
 */
export interface BattedBallRecord {
  /** `State.pitchKey` before the pitch was resolved. */
  pitchKey: number;
  contact: BattedBallType;
  exitVelocity: number;
  launchAngle: number;
  /** Degrees from center field: + toward right field, ±45 the foul lines. */
  angle: number;
  /** Feet from home plate to where it came down, or left the park. */
  distance: number;
  /** Seconds in the air. */
  hangTime: number;
  outcome: PlayOutcome;
  /** Who ended up with the ball. Null for a home run. */
  fielder: FielderRef | null;
  effort: Effort | null;
  caught: boolean;
  /** Where and when the fielder got the ball, in feet and seconds. */
  fieldedAt: { x: number; y: number; time: number } | null;
  missedDive: FielderRef | null;
  error: PlayError | null;
  /**
   * Where the runners and the batter ended up, lead runner first and the batter last.
   * `outAt` is the base of the out, and is missing when the ball was caught.
   */
  moves: Array<RunnerMove & { outAt?: BaseNumber }>;
  /** Throws to a base, in order. Margin is how early the ball was, in seconds. */
  plays: Array<{ base: BaseNumber; margin: number }>;
}
