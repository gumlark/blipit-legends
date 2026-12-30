/**
 * How `flat.webp` is laid out: a row for each body in `crowd.bin`, and across it every pose from
 * every side. The left half holds what is always the same color. The right half says how light the
 * shirt is (red), whether anybody is there (green) and how light the cap is (blue).
 */

/** Poses that a flat figure can take, in order. */
export const FLAT_POSES = ["sit_lap", "sit_clap_shut", "stand_hips", "stand_clap_shut", "arms_up"] as const; // prettier-ignore
/** Seen from the front, then turned by an eighth of a circle at a time until the back. */
export const FLAT_SIDES = 5;
/** Metres that one picture shows, from the floor up. */
export const FLAT_SIZE = { width: 1.2, height: 2.24 } as const;
/** Pixels of one picture. */
export const FLAT_PIXELS = { width: 44, height: 82 } as const;

/** What stands in for a pose seen from far off. */
export const flatPoseOf = (pose: string): number => {
  if (/^(arms_up|jump|pump|wave|clap_high|stretch|hands_on_head|ball_up)/.test(pose)) return 4;
  if (/^(stand_clap)/.test(pose)) return 3;
  if (/^(sit_clap)/.test(pose)) return 1;
  return pose.startsWith("sit") ? 0 : 2;
};
