/** How a ball in play reads to a fan. The words of the play-by-play and the 3D picture go by it. */
export type BattedBallType =
  | "pop_up"
  | "weak_grounder"
  | "hard_grounder"
  | "line_drive"
  | "medium_fly"
  | "deep_fly";

export { computeBatterFatigueFactor } from "./batterFatigue";
export { computeFatigueFactor } from "./fatigue";
