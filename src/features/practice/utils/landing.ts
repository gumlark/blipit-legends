import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

/** Where a hit ball came down. */
export interface Landing {
  t: number;
  at: Vec3;
  /** Whole feet from home plate, as on the board of a ballpark. */
  feet: number;
}

const FEET = 3.28084;
/** Metres. A ball that touches the ground nearer than this goes on as a grounder. */
const GROUNDER = 25;
/** Seconds after which nobody waits for a rolling ball any more. */
const LONGEST = 6;

const endOf = (segment: BallSegment): Vec3 | null =>
  segment.kind === "flight" || segment.kind === "roll" ? segment.to : null;
const away = ([x, , z]: Vec3): number => Math.hypot(x, z);

/**
 * The first place where the ball touched the ground, a seat or a glove. A grounder counts as far as
 * it got before somebody had it.
 */
export const landingOf = ({ ball }: PlayScript, hitAt: number): Landing | null => {
  const flown = ball.filter(({ t0 }) => t0 >= hitAt - 0.01);
  let last: { t: number; at: Vec3 } | null = null;
  for (const [i, segment] of flown.entries()) {
    const at = endOf(segment);
    if (!at || segment.t0 > hitAt + LONGEST) break;
    last = { t: segment.t1, at };
    const next = flown[i + 1];
    const goesOn = next?.kind === "flight" && next.continuation === true;
    if (!goesOn && away(at) >= GROUNDER) break;
  }
  return last && { ...last, feet: Math.round(away(last.at) * FEET) };
};
