import type { BallPath, BallPoint, GroundSpot, PitchFlight, Ratings, Weather } from "../contract";
import { clamp, hypot, keep } from "../math";
import type { Dice } from "../random";
import { TICKS } from "./ball";
import type { BatPhysics, Vector } from "./batPhysics";
import { blockingCatcher } from "./bodies";
import { RADIUS } from "./impact";
import { moundHeight } from "./mound";
import { isOutOfPlay } from "./movedPath";

/** Metres behind the front of the plate at which the mitt takes a pitch, and its middle on a block. */
export const MITT = 1.15;
const DOWN_AT = 1.45;
const GRAVITY = 9.81;

const vector = ([x, y, z]: readonly [number, number, number]): Vector => ({ x, y, z });

export interface Hop {
  /** Metres from where it bounces to the mitt. */
  length: number;
  /** Metres toward first base at which it gets to the catcher. */
  x: number;
}

/** A pitch that bounces before the mitt can take it. Null for any other, and without its flight. */
export const hopOf = ({ position, velocity }: PitchFlight): Hop | null => {
  if (!position || !velocity) return null;
  const [x, y, z] = position;
  const [vx, vy, vz] = velocity;
  const falls = (vy + Math.sqrt(vy * vy + 2 * GRAVITY * Math.max(0, y - RADIUS))) / GRAVITY;
  const lands = z + vz * falls;
  return lands < MITT ? { length: MITT - lands, x: x + ((DOWN_AT - z) / vz) * vx } : null;
};

/**
 * How often he picks one cleanly out of the dirt with somebody on base. A GUESS: nobody publishes it.
 * One that bounces right at the mitt is taken on its way up, and a long hop can be read; those in
 * between are the hard ones. `block.test.ts` holds what comes of it to the majors' wild pitches.
 */
export const picksHop = ({ length, x }: Hop, catcher: Ratings): number => {
  const between = clamp(1 - Math.abs(length - 0.8) / 0.6, 0, 1);
  const wide = clamp((Math.abs(x) - 0.25) / 0.5, 0, 1);
  return clamp((0.66 - 0.26 * between) * (1 - 0.7 * wide) + catcher.fielding * 0.008, 0, 0.92);
};

/** Ticks between two points of the path, besides the touches. */
const STEP = 5;
/** Seconds that he stays down, and after which nobody waits for the ball any longer. */
const STAYS = 0.6;
const LONGEST = 8;

/** Metres he gets to either side on his knees before it is there. */
const SLIDES = 0.5;
/** Metres that he is off, usually. */
const OFF = 0.13;

export interface Block {
  /** Metres toward first base from where he crouched. */
  aside: number;
  /** From the moment the pitch passes the front of the plate, at tick 0. */
  path: BallPath;
}

/**
 * He goes down in front of a pitch in the dirt, and Rapier says where the ball goes from there: it
 * drops off the chest protector, jumps off a shin guard, or gets by him.
 */
export const blockPitch = (
  flyBall: NonNullable<BatPhysics["flyBall"]>,
  { position, velocity, spin }: PitchFlight,
  hop: Hop,
  {
    catcher,
    heightCm,
    weather,
    dice,
  }: { catcher: Ratings; heightCm?: number; weather?: Weather; dice: Dice },
): Block => {
  const off = dice.normal("block") * OFF * (1 - catcher.fielding * 0.02);
  const aside = keep(clamp(hop.x, -SLIDES, SLIDES) + off, 3);
  const start = vector(position!);
  const turning = vector(spin ?? [0, 0, 0]);
  const points: BallPoint[] = [[0, start.x, keep(start.y - RADIUS, 3), start.z]];
  const spins: NonNullable<BallPath["spins"]> = [[0, turning.x, turning.y, turning.z]];
  const strikes: NonNullable<BallPath["strikes"]> = [];
  let lands: number | null = null;
  let leaves: BallPath["leaves"] = null;
  flyBall(
    {
      position: start,
      velocity: vector(velocity!),
      spin: turning,
      weather,
      people: blockingCatcher({ heightCm, aside }).map((thing) => ({ ...thing, until: STAYS })),
    },
    (moment) => {
      const { seconds, position: at, spin: turns, down, touch } = moment;
      const tick = seconds * TICKS;
      if (!leaves && isOutOfPlay(moment, weather?.park))
        leaves = { tick: Math.ceil(tick), how: "outOfPlay" };
      const grounded = touch?.kind === "ground";
      if (grounded) lands ??= tick;
      else if (touch) strikes.push({ tick, id: touch.id, kind: touch.kind });
      if (touch || Math.abs(tick / STEP - Math.round(tick / STEP)) < 1e-9) {
        const hill = moundHeight(at.x, at.z);
        const height = grounded || down ? hill : Math.max(hill, at.y - RADIUS);
        points.push([tick, keep(at.x, 3), keep(height, 3), keep(at.z, 3)]);
        if (touch || down) spins.push([tick, keep(turns.x, 3), keep(turns.y, 3), keep(turns.z, 3)]);
      }
      return seconds > LONGEST;
    },
  );
  const end = points[points.length - 1]![0];
  return {
    aside,
    path: {
      startTick: 0,
      points,
      spins,
      lands: lands ?? end,
      leaves,
      ...(strikes.length > 0 && { strikes }),
    },
  };
};
/** Seconds from a blow until he can put the mitt on a ball at his knees, or is up and after it. */
const AT_HIS_KNEES = 0.45;
const GETS_UP = 0.75;
/** How far toward the backstop his mitt is while he kneels, and how far from there he gets it. */
const MITT_AT = 1.35;
const REACHES = 0.55;

/** The tick at which he can go after it. */
export const upAgain = ({ aside, path: { points, strikes } }: Block): number => {
  // One that goes by him strikes the backstop first, long after he has seen it go.
  const struck = strikes?.find(({ id }) => id.startsWith("catcher:"))?.tick ?? 4;
  const soon = struck + AT_HIS_KNEES * TICKS;
  const [, x, , z] = points.find(([tick]) => tick >= soon) ?? points.at(-1)!;
  const near = hypot(x - aside, z - MITT_AT) < REACHES;
  return Math.ceil(near ? soon : struck + GETS_UP * TICKS);
};

/** Where he is once he has gone down. */
export const blocksFrom = ({ aside }: Block, [x, z]: GroundSpot): GroundSpot => [x + aside, z];
