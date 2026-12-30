import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

import { hidesThePitch } from "./battingView";

/** Where a hit ball came down. */
export interface Landing {
  t: number;
  at: Vec3;
  /** Whole feet from home plate, as on the board of a ballpark. */
  feet: number;
}

const FEET = 3.28084;

/** Metres that a ball lying on the ground is off it, with some to spare. */
const LIES = 0.15;

const endOf = (segment: BallSegment): Vec3 | null =>
  segment.kind === "flight" || segment.kind === "roll" ? segment.to : null;
const away = ([x, , z]: Vec3): number => Math.hypot(x, z);

/** The first place where the ball touched the ground or a seat. */
export const landingOf = ({ ball }: PlayScript, hitAt: number): Landing | null => {
  const flown = ball.filter(({ t0 }) => t0 >= hitAt - 0.01);
  for (const [i, segment] of flown.entries()) {
    const at = endOf(segment);
    if (!at) return null;
    const next = flown[i + 1];
    const goesOn = next?.kind === "flight" && next.continuation === true;
    // Off a wall it goes on through the air.
    const isUp = next?.kind === "flight" && at[1] - groundHeight(at[0], at[2]) > LIES;
    if (!goesOn && !isUp) return { t: segment.t1, at, feet: Math.round(away(at) * FEET) };
  }
  return null;
};

/**
 * The spot on the grass or the dirt for a cone. Null for a ball that came down in the seats, or
 * where a cone would stand between the hitter and the next pitch.
 */
export const coneSpot = ({ at: [x, y, z] }: Landing): Vec3 | null => {
  const ground = groundHeight(x, z);
  const spot: Vec3 = [x, ground, z];
  return y - ground < LIES && !hidesThePitch(spot) ? spot : null;
};
