/**
 * The ballpark in feet. Home plate is (0, 0), x grows toward first base and y
 * toward center field. The 3D broadcast draws the same fence.
 */

export type FieldPosition = "P" | "C" | "1B" | "2B" | "3B" | "SS" | "LF" | "CF" | "RF";

export const isOutfielder = (position: FieldPosition): boolean =>
  position === "LF" || position === "CF" || position === "RF";

/** Bases by number: 1 first, 2 second, 3 third, 4 home. */
export type BaseNumber = 1 | 2 | 3 | 4;

const WARNING_TRACK_FT = 15;
const FOUL_LINE_DEGREES = 45;

/** Distance to the fence: 400 ft to center (0°), 330 ft down either line (±45°). */
export const fenceDistance = (angle: number): number => {
  const share = angle / FOUL_LINE_DEGREES;
  return 400 - 70 * share * share;
};

export const isWarningTrack = (angle: number, distance: number): boolean =>
  distance >= fenceDistance(angle) - WARNING_TRACK_FT;

/** Where a spray angle points, for the play-by-play. */
export const fieldDirection = (
  angle: number,
): "left" | "left-center" | "center" | "right-center" | "right" => {
  if (angle < -27) return "left";
  if (angle < -10) return "left-center";
  if (angle <= 10) return "center";
  if (angle <= 27) return "right-center";
  return "right";
};
