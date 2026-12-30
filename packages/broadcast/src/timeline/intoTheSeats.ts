import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { handsNear } from "@blipit/scene3d/renderer/ballpark/stands";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Ends a ball in the hands of whoever sits where it was going, or leaves it where no seats are. */
export const intoTheSeats = (to: Vec3): Vec3 => handsNear(to[0], to[2]) ?? to;

/** Seconds before the end in which the way of a ball bends over to the seat it ends at. */
const BENDS = 1;

/**
 * The same way, but into the hands at a seat at `t`, which is in its last leg. The seat may be
 * two metres beside it, and the engine's legs are a tenth of a second: over that short a time the
 * ball would jump aside, so it goes over little by little.
 */
export const bendInto = (legs: readonly Flight[], t: number, seat: Vec3): Flight[] => {
  const last = legs[legs.length - 1]!;
  const end = flightPosition(last, t);
  const starts = Math.max(legs[0]!.t0, t - BENDS);
  const moved = (at: Vec3, when: number): Vec3 => {
    const share = Math.max(0, (when - starts) / Math.max(1e-6, t - starts)) ** 2;
    return [0, 1, 2].map((i) => at[i]! + (seat[i]! - end[i]!) * share) as unknown as Vec3;
  };
  return [...legs.slice(0, -1), { ...last, t1: t, to: end }].map((leg) =>
    leg.t1 <= starts ? leg : { ...leg, from: moved(leg.from, leg.t0), to: moved(leg.to, leg.t1) },
  );
};
