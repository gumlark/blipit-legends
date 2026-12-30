import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, GRAVITY } from "@blipit/scene3d/field/geometry";
import { hillAt } from "@blipit/scene3d/renderer/ballpark/layout";
import { flight } from "@blipit/scene3d/timeline/ballistics";

/** Metres that a ball comes back off the dark wall while it drops, for each second. */
const BACK = 5;
/** The dark wall is this near behind a ball that struck it. */
const [STEP, STEPS] = [0.3, 5];

/**
 * The engine is done with a home run as soon as it strikes the dark wall behind center field. This
 * lets it drop from there and lie on the grassy hill. Null for a ball that isn't over the hill.
 */
export const ontoTheHill = (t: number, at: Vec3) => {
  const far = Math.hypot(at[0], at[2]);
  const nearer = (metres: number) => [at[0] - (at[0] * metres) / far, at[2] - (at[2] * metres) / far] as const; // prettier-ignore
  // Against the wall it can be a little past the end of the hill.
  const from = Array.from({ length: STEPS }, (_, i) => i * STEP).find(
    (metres) => hillAt(...nearer(metres)) !== null,
  );
  if (from === undefined) return null;
  const falls = (to: readonly [number, number]) =>
    Math.sqrt((2 * Math.max(0, at[1] - BALL_RADIUS - (hillAt(...to) ?? 0))) / GRAVITY);
  const struck = from > 0 || hillAt(...nearer(-STEP)) === null;
  const back = struck ? Math.max(from, BACK * falls(nearer(from))) : 0;
  const to = nearer(back);
  const lasts = Math.max(0.05, falls(to));
  return flight(t, t + lasts, at, [to[0], (hillAt(...to) ?? 0) + BALL_RADIUS, to[1]]);
};
