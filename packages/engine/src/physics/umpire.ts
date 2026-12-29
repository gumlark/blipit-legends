import type { CheckedSwing, Hand, PlateSpot, Setup, Umpire } from "../contract";
import { hypot } from "../math";
import type { Dice } from "../random";

export const isStrike = (spot: PlateSpot): boolean =>
  Math.abs(spot.x) <= 1 && Math.abs(spot.y) <= 1;

/** How far a pitch is outside the zone, or inside it when negative. */
export const outsideBy = (spot: PlateSpot): number => {
  const x = Math.abs(spot.x) - 1;
  const y = Math.abs(spot.y) - 1;
  return x > 0 && y > 0 ? hypot(x, y) : Math.max(x, y);
};

/** Wrong calls in every 1,000 pitches taken, when nobody says who the umpire is. */
const AVERAGE_MISSES = 70;
/**
 * How far off an umpire's eye is for each wrong call in 1,000, and how far their zone's edge lies
 * outside the real one. Both grow with the miss rate, so a wide or tight zone changes which calls
 * are missed and not how many. Measured on the pitches that batters take.
 */
const EYE: Record<Umpire["zone"], { blur: number; edge: number }> = {
  tight: { blur: 0.0019, edge: -0.00095 },
  average: { blur: 0.0021, edge: 0 },
  wide: { blur: 0.0018, edge: 0.0009 },
};

/** Can this umpire call a game? Setups and saves come from outside. */
export const isUmpire = (umpire: Umpire): boolean =>
  Number.isFinite(umpire?.missRate) &&
  umpire.missRate >= 0 &&
  Object.keys(EYE).includes(umpire.zone);

/** The umpire calls what they see, and near the edges that can be wrong. */
export const umpireSeesStrike = (
  spot: PlateSpot,
  umpire: Pick<Umpire, "missRate" | "zone"> | undefined,
  dice: Dice,
  margin = outsideBy(spot),
): boolean => {
  const { missRate, zone } = umpire ?? { missRate: AVERAGE_MISSES, zone: "average" };
  const { blur, edge } = EYE[zone];
  return margin + dice.normal("umpire") * blur * missRate <= edge * missRate;
};

/** How far off an umpire's eye is on how far a bat came, for each wrong call in 1,000 pitches. */
const BAT_BLUR = 0.001;
/** This near to half way, the plate umpire asks the one who can see the bat from the side. */
const TOO_CLOSE = 0.06;
/** A catcher asks about anything he can call a swing with a straight face, and it costs nothing. */
const HOPES = 0.3;
/** He has his eye on the pitch, so he only half sees the bat. */
const CATCHER_BLUR = 0.1;

/** How far past half way an umpire thinks the bat came. */
const looks = (reach: number, umpire: Umpire | undefined, key: string, dice: Dice): number =>
  reach - 0.5 + dice.normal(key) * BAT_BLUR * (umpire?.missRate ?? AVERAGE_MISSES);

/** The umpire who sees the bat from the side: at first for a right-handed batter, else at third. */
const downTheLine = (
  reach: number,
  side: Hand,
  umpires: Setup["umpires"],
  dice: Dice,
): Pick<CheckedSwing, "went" | "by"> => {
  const by = side === "R" ? "first" : "third";
  return { went: looks(reach, umpires?.[by], "appealEye", dice) > 0, by };
};

/** Did the batter go? Whoever rules on it can be wrong, as often as their eye is. */
export const ruleOnCheck = (
  reach: number,
  side: Hand,
  umpires: Setup["umpires"],
  dice: Dice,
): CheckedSwing => {
  const fromPlate = looks(reach, umpires?.plate, "checkEye", dice);
  if (Math.abs(fromPlate) >= TOO_CLOSE) return { reach, went: fromPlate > 0, by: "plate" };
  return { reach, ...downTheLine(reach, side, umpires, dice), askedBy: "plate" };
};

/**
 * The plate umpire has called a ball. The catcher may have him ask down the line, and that answer
 * stands. Nobody asks twice, and there is nothing to ask about a strike.
 */
export const catcherAsks = (
  check: CheckedSwing,
  side: Hand,
  umpires: Setup["umpires"],
  dice: Dice,
): CheckedSwing => {
  const { reach, went, by } = check;
  if (went || by !== "plate") return check;
  if (reach - 0.5 + dice.normal("catcherEye") * CATCHER_BLUR < -HOPES) return check;
  return { reach, ...downTheLine(reach, side, umpires, dice), askedBy: "catcher" };
};
