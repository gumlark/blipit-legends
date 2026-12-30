import { distanceToWall } from "../renderer/ballpark/layout";
import { BASES, distance, type GroundPoint, HOME, RUBBER_DISTANCE } from "./geometry";
import { MOUND_CENTRE_Z, MOUND_RADIUS } from "./ground";

const FT = 0.3048;
const BASE_PATH = 90 * FT;
/** Half the width of a line of chalk. */
const CHALK = 0.051;
/** The batters' feet have rubbed out whatever chalk is nearer to the plate than this. */
const TRODDEN = 1.6;
const WARNING_TRACK = 4.6;

export type Surface = "grass" | "dirt" | "chalk";

/** Metres into fair ground from the foul lines to first and to third. */
const fromLines = ([x, z]: GroundPoint) => ({
  first: (-x - z) * Math.SQRT1_2,
  third: (x - z) * Math.SQRT1_2,
});

/** Metres to the middle of the nearest line that somebody runs across or along. */
export const chalkAway = (spot: GroundPoint): number => {
  const { first, third } = fromLines(spot);
  // The chalk itself is fair, so its middle lies inside the line's outer edge.
  const line = Math.abs(Math.min(first, third) - CHALK);
  const inLane = third > BASE_PATH / 2 && third < BASE_PATH;
  return inLane ? Math.min(line, Math.abs(first + 3 * FT)) : line;
};

/**
 * What the field is made of at a place. Agrees with `renderer/ballpark/groundShader.ts`, which paints it, except that
 * the boxes of the batters, the catcher and the coaches count as what they are drawn on.
 */
export const surfaceAt = (spot: GroundPoint): Surface => {
  const [x, z] = spot;
  const home = distance(spot, HOME);
  const { first, third } = fromLines(spot);
  const across = Math.min(first, third);
  const along = Math.max(first, third);
  const wall = distanceToWall(x, z);
  if (chalkAway(spot) <= CHALK && along > 0 && home > TRODDEN && wall > 0.3) return "chalk";
  const corner = Math.min(...BASES.map((base) => distance(spot, base)));
  const onGrass =
    across > 3 * FT && along < BASE_PATH - 3 * FT && corner > 13 * FT && home > 13 * FT;
  const skinned =
    Math.hypot(x, z + RUBBER_DISTANCE) < 95 * FT && across > -2.3 && along > 21 && !onGrass;
  const lane = Math.abs(across) < 3.2 * FT && along >= 0 && along < 21;
  const mound = Math.hypot(x, z - MOUND_CENTRE_Z) < MOUND_RADIUS;
  const dirt = skinned || lane || mound || home < 13 * FT || (wall > 0 && wall < WARNING_TRACK);
  return dirt ? "dirt" : "grass";
};
