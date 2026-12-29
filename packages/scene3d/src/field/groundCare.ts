import type { GroundPoint } from "./geometry";
import { RUBBER_DISTANCE } from "./geometry";

/**
 * What the grounds crew does to the dirt, in numbers. Mats are pulled round the rubber in lanes, so
 * a place on the dirt is a distance from the rubber and an angle: 0 straight toward the stands on
 * that side, a right angle toward center field. Both halves of the infield are done alike.
 */

/** Width of the steel mats, metres. */
export const MAT_WIDTH = 1.8;
/** Metres from whoever pulls one to the middle of it. */
export const MAT_BEHIND = 2.1;

/** Middles of the lanes, from the outer edge in, in the order a pair pulls its mats over them. */
export const LANES = { outer: [27.8, 25.9], inner: [21.1, 23] } as const;
/** Lanes farther out than this are done on the way out, the others on the way back. */
export const LANE_TURN = (LANES.outer[0] + LANES.inner[0]) / 2;
/** Where the outermost and innermost mats end, metres from the rubber. */
export const LANE_ENDS = [LANES.inner[0] - 1.15, LANES.outer[0] + 1.15] as const;

/** How far round the lanes a place is, seen from its own side of the field. */
export const angleRound = ([x, z]: GroundPoint): number =>
  Math.atan2(-RUBBER_DISTANCE - z, Math.abs(x));

/** A spot on the dirt on one side of the field: 1 toward first base, -1 toward third. */
export const dirtSpot = (side: 1 | -1, metres: number, angle: number): GroundPoint => [
  side * metres * Math.cos(angle),
  -RUBBER_DISTANCE - metres * Math.sin(angle),
];

/** The angle reached in each lane, outermost first. */
export type LaneFronts = readonly [number, number, number, number];
/** Beyond any angle there is: a lane done on the way out, or one not begun on the way back. */
export const PAST_ALL = 9;
const ALL_DONE: LaneFronts = [PAST_ALL, PAST_ALL, -1, -1];

/** The batter's box: its middle on the first-base side, and half its size, to the middle of the chalk. */
export const BATTERS_BOX = { at: [0.978, -0.216], half: [0.61, 0.914] } as const;
const [WIDE, LONG] = BATTERS_BOX.half;
/** Metres of chalk round a batter's box. */
export const BOX_ROUND = 4 * (WIDE + LONG);
/** Metres from the chalk to whoever walks round it with the frame on their left. */
export const OUTSIDE_BOX = 0.44;
/** Metres from whoever lays the frame down to the middle of it. */
export const STENCIL_AHEAD = WIDE + OUTSIDE_BOX;

/** From the field to a box: away from the plate, and toward the pitcher on the first-base side. */
const inBox = (side: 1 | -1, [x, z]: GroundPoint): GroundPoint => [
  side * x - BATTERS_BOX.at[0],
  side * (BATTERS_BOX.at[1] - z),
];
export const fromBox = (side: 1 | -1, [out, up]: GroundPoint): GroundPoint => [
  side * (BATTERS_BOX.at[0] + out),
  BATTERS_BOX.at[1] - side * up,
];

/** The place in a box so many metres round its chalk, from the middle of the side away from the plate. */
export const boxOutline = (metres: number): GroundPoint => {
  const corners = [LONG, LONG + 2 * WIDE, 3 * LONG + 2 * WIDE, 3 * LONG + 4 * WIDE];
  if (metres < corners[0]) return [WIDE, metres];
  if (metres < corners[1]) return [WIDE - (metres - corners[0]), LONG];
  if (metres < corners[2]) return [-WIDE, LONG - (metres - corners[1])];
  if (metres < corners[3]) return [metres - corners[2] - WIDE, -LONG];
  return [WIDE, metres - BOX_ROUND];
};

/** How far round the chalk the point is that somebody beside it is nearest to. */
export const roundBox = (side: 1 | -1, at: GroundPoint): number => {
  const [x, y] = inBox(side, at);
  const [u, v] = [Math.max(-WIDE, Math.min(WIDE, x)), Math.max(-LONG, Math.min(LONG, y))];
  if (WIDE - Math.abs(u) > LONG - Math.abs(v))
    return v > 0 ? LONG + WIDE - u : 3 * LONG + 2 * WIDE + u + WIDE;
  if (u < 0) return 2 * LONG + 2 * WIDE - v;
  return v < 0 ? BOX_ROUND + v : v;
};

/** What the infield looks like at one moment. All shares run from 0 to 1. */
export interface GroundCare {
  /** Cleat marks everywhere, from freshly dragged to trodden all game. */
  worn: number;
  /** The same in the lanes: before the mats have come by, and after. */
  lanes: { before: number; after: number };
  /** How far round the lanes were pulled the last time, radians. */
  reach: number;
  /** Where the mats are, toward first and toward third base. */
  swept: readonly [first: LaneFronts, third: LaneFronts];
  /** Water on the dirt: everywhere, and in the wedge behind second base. */
  wet: readonly [around: number, middle: number];
  /** The dirt has chalk from here outward, metres from home. */
  chalkedFrom: number;
  /** The same for the runner's lane beside the first-base line, metres along that line. */
  laneFrom: number;
  /** Metres of chalk round the batter's boxes toward first and toward third, as `boxOutline` goes. */
  boxes: readonly [first: number, third: number];
}

/** The infield as it is once everybody has gone and nothing has been played on it. */
export const FRESH_GROUND: GroundCare = {
  worn: 0,
  lanes: { before: 0, after: 0 },
  reach: Math.PI / 2,
  swept: [ALL_DONE, ALL_DONE],
  wet: [0, 0],
  chalkedFrom: 0,
  laneFrom: 0,
  boxes: [BOX_ROUND, BOX_ROUND],
};

/** Metres from the bar at the front of a mat to its end. */
export const MAT_LENGTH = 1.15;
/** Share of a mat's width that is left when it is folded to be pulled across the grass. */
const FOLDED = 0.45;
/** Metres into fair ground over which it is unfolded. */
const UNFOLDS = 1.6;

/** A mat is as wide as it goes on the dirt, and folded on the grass outside the lines. */
export const matSpread = ([x, z]: GroundPoint): number => {
  const fair = Math.min(1, Math.max(0, ((-z - Math.abs(x)) * Math.SQRT1_2) / UNFOLDS));
  return FOLDED + (1 - FOLDED) * fair * fair * (3 - 2 * fair);
};
