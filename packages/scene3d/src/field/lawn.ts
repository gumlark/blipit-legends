import { angleOf, BATTERS_EYE, distanceToWall } from "../renderer/ballpark/layout";

/**
 * The grass behind the center field fence. It rises to the foot of the batter's eye, the big dark
 * wall. Metres behind the fence, and how high the grass is there.
 */
export const LAWN = [
  { out: 0.34, y: 0.5 },
  { out: 8, y: 2.2 },
  { out: BATTERS_EYE.out, y: 2.6 },
] as const;

/** Nothing nearer to home plate than this is behind the fence in center field, metres. */
const NEAREST = 115;

/** How high the grass is at a place on it, or null anywhere else. */
export const lawnHeight = (x: number, z: number): number | null => {
  if (z > 0 || x * x + z * z < NEAREST * NEAREST) return null;
  if (Math.abs(angleOf(x, z)) > BATTERS_EYE.half) return null;
  const out = -distanceToWall(x, z);
  const next = LAWN.findIndex((edge) => out <= edge.out);
  if (next < 1) return null;
  const [from, to] = [LAWN[next - 1]!, LAWN[next]!];
  return from.y + ((to.y - from.y) * (out - from.out)) / (to.out - from.out);
};
