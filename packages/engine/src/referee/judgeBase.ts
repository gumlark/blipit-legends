import type { Bag, BagCall, GroundSpot, PlayerId, Setup, Triple } from "../contract";
import { clamp } from "../math";
import { BAG_AT, TICKS } from "../physics";
import type { Dice } from "../random";

const OFFICIAL = { 1: "first", 2: "second", 3: "third", 4: "plate" } as const;

/** Approximate eye positions relative to each bag, in park coordinates.
 * The defender's torso can screen the glove. An umpire cannot see a future
 * position, so use the actual position at contact, including on a late swipe. */
const ANGLE: Record<Bag, GroundSpot> = { 1: [3, 3], 2: [0, 4], 3: [-3, 3], 4: [0, 3] };
function screenedAt(bag: Bag, holder: GroundSpot, point: GroundSpot) {
  const x = BAG_AT[bag][0] + ANGLE[bag][0] - point[0];
  const z = BAG_AT[bag][1] + ANGLE[bag][1] - point[1];
  const dx = holder[0] - point[0],
    dz = holder[1] - point[1];
  const reach = (dx * x + dz * z) / (x * x + z * z);
  if (!(reach > 0 && reach < 1)) return false;
  const sideX = dx - reach * x,
    sideZ = dz - reach * z;
  return sideX * sideX + sideZ * sideZ < 0.24 * 0.24;
}

/** Preserve the actual contact times even on a missed call. Jitter is limited
 * to millisecond finishes seen within one sample. Treat exact ties as safe.
 * The crew's existing pitch accuracy scales the timing spread.
 * A miss or an uncontrolled ball never gets here. */
export const judgeBase = (
  umpires: Setup["umpires"],
  dice: Dice,
  runner: PlayerId,
  by: PlayerId,
  bag: Bag,
  kind: BagCall["kind"],
  holder: GroundSpot,
  contactTick: number,
  arrivalTick?: number,
  tagPoint?: Triple,
): BagCall => {
  const point: GroundSpot = tagPoint ? [tagPoint[0], tagPoint[2]] : BAG_AT[bag];
  const screened = screenedAt(bag, holder, point);
  const lead = arrivalTick === undefined ? Infinity : (arrivalTick - contactTick) / TICKS;
  const tie = Math.abs(lead) <= 1e-10 / TICKS;
  const actual = !tie && lead > 0;
  let out = actual;
  if (!tie && Math.abs(lead) < 0.006) {
    const umpire = umpires?.[OFFICIAL[bag]];
    const rate = umpire && Number.isFinite(umpire.missRate) ? umpire.missRate : 70;
    const spread = (screened ? 0.0018 : 0.0008) * clamp(rate / 70, 0, 2);
    const error =
      dice.normal("bag-eye", umpire?.id ?? bag, runner, by, kind, Math.ceil(contactTick)) * spread;
    out = lead + clamp(error, -0.006, 0.006) > 0;
  }
  return {
    by,
    runner,
    bag,
    kind,
    contactTick,
    ...(arrivalTick === undefined ? {} : { arrivalTick }),
    ...(tagPoint && { tagPoint }),
    correct: out === actual,
    out,
    screened,
  };
};
