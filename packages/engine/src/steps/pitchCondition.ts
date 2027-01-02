import type { Player, PlayerId, Ratings, TeamNow } from "../contract";
import { clamp } from "../math";
import { drawNormal } from "../random";

/** The same arm can have more life one day than another. One draw for the outing,
 * independent of the pitch count, the score and how the game is watched. */
export const pitchingToday = (seed: number, { id, ratings }: Player) => {
  const form = clamp(drawNormal(seed, ["pitcherForm", id]), -2, 2);
  return {
    // Alter the physical spin without also changing the hitter's uncertainty.
    movement: ratings.movement + 6 * form,
    arm: {
      ...ratings,
      velocity: ratings.velocity + 3 * form,
      control: ratings.control + 2 * form,
    } satisfies Ratings,
  };
};

/** Only completed turns in which this batter saw this arm deliver a pitch count. */
export const looksAtPitcher = (
  { facedOnPitches = [] }: Pick<TeamNow, "facedOnPitches">,
  hitter: PlayerId,
): number => {
  let looks = 0;
  for (const id of facedOnPitches) if (id === hitter) looks++;
  return Math.min(looks, 2);
};
