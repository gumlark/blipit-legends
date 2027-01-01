import type {
  Hand,
  PitchFlight,
  PitchKind,
  PitchPlan,
  PlateSpot,
  PlayerId,
  Ratings,
  SeenPitch,
  TeamNow,
} from "../contract";
import { keep } from "../math";
import type { Dice } from "../random";
import { measured } from "./impact";
import { forcedDelivery, pitchAtPlate, type Pitcher3D } from "./pitchFlight3d";
import { earlyPitch } from "./pitchRead";
import { gripSpeed } from "./pitchStyle";
import { outsideBy } from "./umpire";

/** Metres a second out of an average hand: 94.6, 93.5, 89.5, 85.5, 80.3, 86 and 86.8 mph. */
export const TYPICAL_SPEED: Record<PitchKind, number> = {
  ...{ fastball: 42.3, sinker: 41.8, cutter: 40, slider: 38.2 },
  ...{ curveball: 35.9, changeup: 38.4, splitter: 38.8 },
};
/** Seconds from the first move to the release. */
export const WINDUP = 0.9;

/** How much is left of a pitcher after this many pitches: 1 when fresh, never below 0.6. */
export const freshness = (
  { pitches, thisHalf = 0 }: Pick<TeamNow, "pitches" | "thisHalf">,
  stamina: number,
): number => {
  const outing = Math.max(0, pitches - 70 - stamina * 1.5) * 0.008;
  // A long stretch without a break also takes the edge off a fresh arm.
  const stretch = Math.min(0.28, Math.max(0, thisHalf - 18) * 0.014);
  return 1 - Math.min(0.4, Math.max(outing, stretch));
};

/** How far a pitch ends up from where it was aimed, for an average pitcher. */
const SCATTER = { x: 0.62, y: 0.62 };
/** Command reduces the variable part of release error. Even a great arm still
 * has to repeat the delivery. Returns diminish as the pitcher's control improves. */
export const commandSpread = (control: number): number =>
  1 - (0.006 * control) / (1 + 0.025 * Math.max(0, control));

/** How much higher than it ends up a pitch looks on the way in, and how hard it is to read. */
const LOOK: Record<PitchKind, { drop: number; blur: number }> = {
  fastball: { drop: -0.08, blur: 0.295 },
  sinker: { drop: 0.075, blur: 0.25 },
  cutter: { drop: -0.01, blur: 0.32 },
  slider: { drop: 0.015, blur: 0.385 },
  curveball: { drop: 0.05, blur: 0.365 },
  changeup: { drop: 0.055, blur: 0.37 },
  splitter: { drop: 0.075, blur: 0.395 },
};

/** How much harder each pitch is to read from the side the batter stands on, and easier from the other. */
const SIDE: Record<PitchKind, number> = {
  ...{ fastball: 0.05, sinker: 0.09, cutter: 0.03, slider: 0.12 },
  ...{ curveball: 0.07, changeup: 0.01, splitter: 0.01 },
};

export interface PitchBy {
  pitcherId?: PlayerId;
  pitcher: Ratings;
  batter: Ratings;
  /** The pitcher throws from the side the batter stands on. */
  sameSide: boolean;
  /** What is left of the pitcher, from `freshness`. */
  fresh: number;
  /** Residual location error after tracking the pitch into a committed swing. */
  tracking?: number;
  /** Physical delivery and the conditions in which it is observed. */
  observer?: Pitcher3D;
}

/** How much more of a misread is left along the bat than up and down. */
const ALONG = 1.3;
/** How much a hitter's correction depends on how wrong he was, from 0 for not at all to 1. */
const FOOLED = 0.7;

/**
 * A hitter puts a small misread right and stays fooled by a big one. Takes the misread across and
 * up, each as a multiple of the usual one. The answer goes with `tracking` and averages nearly 1.
 */
export const stillWrong = (across: number, up: number): number =>
  1 - FOOLED + FOOLED * Math.min((across * across + up * up) / 2, 2.5);

/** The second look follows a straighter pitch more easily. A small part of the
 * first mistake persists even on a good read, and a big one can still be corrected. */
const TRACKING: Record<PitchKind, number> = {
  fastball: 0.84,
  sinker: 0.75,
  cutter: 0.9,
  slider: 1.02,
  curveball: 1,
  changeup: 1.02,
  splitter: 1,
};

// The hitter has already committed. A final glimpse can adjust the first read,
// but the hitter who read it well should keep most of that advantage.
const LATE_ADJUSTMENT = 0.18;
export const residualRead = (kind: PitchKind, error: number) =>
  TRACKING[kind] * (error + LATE_ADJUSTMENT * (1 - error));

export const throwPitch = (
  plan: PitchPlan,
  { pitcherId, pitcher, batter, sameSide, fresh, tracking, observer }: PitchBy,
  dice: Dice,
): PitchFlight => {
  const extra = pitcherId === undefined ? 0 : gripSpeed(pitcherId, plan.kind) * 0.44704;
  const speed = keep(
    (TYPICAL_SPEED[plan.kind] + extra) * (0.93 + 0.07 * fresh) * (1 + pitcher.velocity * 0.002) +
      dice.normal("speed") * 0.6,
    3,
  );
  const wide = commandSpread(pitcher.control) * (1.3 - 0.3 * fresh);
  const spot = {
    x: keep(plan.target.x + dice.normal("missX") * SCATTER.x * wide, 4),
    y: keep(plan.target.y + dice.normal("missY") * SCATTER.y * wide, 4),
  };
  // As much faster or slower than the throw was worked out as his arm is than an average one.
  const pace = speed / TYPICAL_SPEED[plan.kind];
  const forced = plan.forced && observer && forcedDelivery(plan.forced, { spot, pace }, observer);
  const { drop, blur } = LOOK[plan.kind];
  const break_ = (1 + pitcher.movement * 0.007) * (0.88 + 0.12 * fresh);
  const side = 1 + (sameSide ? 1 : -1) * SIDE[plan.kind];
  const fooled = blur * break_ * side * (1 - batter.contact * 0.009);
  const missedX = dice.normal("seenX") * fooled;
  const missedY = dice.normal("seenY") * fooled;
  const flight: PitchFlight = {
    kind: plan.kind,
    speed,
    arrives: keep(17 / speed, 4),
    spot,
    seen: { x: 0, y: 0 },
  };
  if (forced)
    Object.assign(flight, {
      forced: plan.forced,
      speed: keep(forced.speed, 3),
      arrives: keep(17 / forced.speed, 4),
      spot: { x: keep(forced.spot.x, 4), y: keep(forced.spot.y, 4) },
      release: forced.release,
      spin: forced.spin,
    });
  let first = flight.spot;
  let later = flight.spot;
  if (observer) {
    const pitch = pitchAtPlate(flight, observer, dice);
    flight.arrives = keep(pitch.arrives, 4);
    flight.release = measured(pitch.release);
    flight.releaseVelocity = measured(pitch.releaseVelocity);
    flight.position = measured(pitch.position);
    flight.velocity = measured(pitch.velocity);
    flight.spin = measured(pitch.spin);
    flight.crossing = measured(pitch.crossing);
    flight.crosses = keep(pitch.crosses, 4);
    const read = earlyPitch(pitch, observer.batterHeightCm, observer.weather);
    first = read.seen;
    later = read.tracked;
    flight.readTime = keep(read.arrives, 4);
  }
  flight.seen = { x: keep(first.x + missedX, 4), y: keep(first.y + drop * break_ + missedY, 4) };
  if (tracking !== undefined) {
    const error = stillWrong(missedX / fooled, missedY / fooled);
    const left = tracking * residualRead(plan.kind, error);
    flight.tracked = {
      x: keep(later.x + missedX * left * ALONG, 4),
      y: keep(later.y + (drop * break_ + missedY) * left, 4),
    };
  }
  return flight;
};

/** Older saved pitches carry only the historical clock. */
export const readTime = (flight: PitchFlight) => flight.readTime ?? flight.arrives;

/** Share of what a batter got wrong at first that he has seen by then. As `tracking` leaves it. */
const LATE = 0.42;
/** Where the ball seems to be going once it is nearly there, too late for anything but holding up. */
export const lateLook = ({ spot, seen, tracked }: PitchFlight): PlateSpot =>
  tracked ?? { x: seen.x + (spot.x - seen.x) * LATE, y: seen.y + (spot.y - seen.y) * LATE };

/** How far the last pitch pulls a batter's timing toward its own speed. */
const LEAN = 0.08;
/** Seconds a batter's timing is off, for a pitch of ordinary speed. */
const TIMING: Record<PitchKind, number> = {
  ...{ fastball: 0.0136, sinker: 0.013, cutter: 0.0138, slider: 0.0142 },
  ...{ curveball: 0.0152, changeup: 0.0152, splitter: 0.0152 },
};

/**
 * The batter's guess of when the ball gets there. Harder pitches leave less time to judge, and a
 * batter who has just seen a fastball is early on a changeup.
 */
export const guessArrival = (
  flight: PitchFlight,
  batter: Ratings,
  before: readonly SeenPitch[],
  dice: Dice,
): number => {
  const typical = TYPICAL_SPEED[flight.kind];
  const last = before[before.length - 1];
  const lean = last ? 17 / TYPICAL_SPEED[last.kind] - 17 / typical : 0;
  const faster = (flight.speed / typical) * (flight.speed / typical);
  // Multiplied out, because browsers may differ in the last digit of a power.
  const hard = faster * faster * faster;
  return (
    readTime(flight) +
    lean * LEAN +
    dice.normal("timing") * TIMING[flight.kind] * hard * (1 - batter.contact * 0.009)
  );
};

/** A pitch far enough inside to touch the batter. Positive x is first base side. */
export const hitsBatter = (spot: PlateSpot, side: Hand): boolean =>
  (side === "R" ? -spot.x : spot.x) > 2.18 && Math.abs(spot.y) < 2.2;
/** Chance that the catcher doesn't hold on to it. */
export const getsAway = (spot: PlateSpot, catcher: Ratings): number =>
  (spot.y < -1.7 ? 0.12 : 0.0025) * (1 - catcher.fielding * 0.02);

/** Chance that a tip stays in the catcher's glove. */
export const holdsTip = (spot: PlateSpot, catcher: Ratings): number =>
  (outsideBy(spot) > 0.5 ? 0.45 : 0.75) * (1 + catcher.fielding * 0.004);
