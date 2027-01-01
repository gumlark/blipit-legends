import type { Call, CheckedSwing, Hand, PlateSpot, Setup, Umpire } from "../contract";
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
/** The plate view needs a clear offer. This is a model of uncertainty, not an OBR angle. */
const TOO_CLOSE = 0.16;

type Request = NonNullable<CheckedSwing["appeal"]>["requestedBy"];
type AppealWindow =
  | "beforePlay"
  | "playAttempted"
  | "nextPitch"
  | "halfEndingPlay"
  | "fieldCleared";

/** OBR 8.02(c) Comment. On a half-ending play the defense still has time until
 * all its infielders have left fair territory. */
export const canAskOnCheck = (call: Call, when: AppealWindow): boolean =>
  call === "ball" && (when === "beforePlay" || when === "halfEndingPlay");

/** Each observer sees the bat, never another observer's estimate or the eventual result. */
const requestCheck = (reach: number, dice: Dice): Request | null => {
  const seesOffer = (key: string) =>
    reach + dice.normal(key) * BAT_BLUR * AVERAGE_MISSES >= 0.5 - TOO_CLOSE;
  if (seesOffer("catcherEye")) return "catcher";
  return seesOffer("managerEye") ? "manager" : null;
};

export const ruleOnCheck = (
  reach: number,
  side: Hand,
  umpires: Setup["umpires"],
  dice: Dice,
  taken: () => "hitBatter" | "calledStrike" | "ball",
): CheckedSwing => {
  const looks = (umpire: Umpire | undefined, key: string): number =>
    reach - 0.5 + dice.normal(key) * BAT_BLUR * (umpire?.missRate ?? AVERAGE_MISSES);
  const went = looks(umpires?.plate, "checkEye") >= TOO_CLOSE;
  const plate: CheckedSwing = { reach, went, by: "plate" };
  if (went) return plate;
  // Requests are immediate, before runner resolution. No later input can reopen this pitch.
  const initial = taken();
  if (!canAskOnCheck(initial, "beforePlay")) return plate;
  const requestedBy = requestCheck(reach, dice);
  if (!requestedBy) return plate;
  const appeal = { initial: "ball", requestedBy, via: "plate" } as const;
  const by = side === "R" ? "first" : "third";
  return { reach, appeal, went: looks(umpires?.[by], "appealEye") > 0, by };
};
