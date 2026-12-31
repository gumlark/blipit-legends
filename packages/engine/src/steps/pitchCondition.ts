import type { Player, Ratings, TeamNow } from "../contract";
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

/** A pinch hitter doesn't inherit the previous batter's looks at this pitcher.
 * Neither does a new arm inherit the starter's trips through the order. */
export const looksAtPitcher = (
  mound: Pick<TeamNow, "battersFaced">,
  batter: { turns: number; lineupSize: number },
) => Math.min(2, batter.turns, Math.floor(mound.battersFaced / batter.lineupSize));
