import type { SwingShape } from "../contract";
import { keep } from "../math";

/** Degrees that a bat can climb less or more than in a level swing and still be a swing. */
export const LOFT = { least: -10, most: 5 } as const;

/** Nothing at all is a shape too: the swing that the hitter has anyway. */
export const isShape = (shape: unknown): boolean => {
  if (shape === undefined) return true;
  if (shape === null || typeof shape !== "object" || !("loft" in shape)) return false;
  const { loft } = shape;
  return typeof loft === "number" && loft >= LOFT.least && loft <= LOFT.most;
};

export const keptShape = ({ loft }: SwingShape): SwingShape => ({ loft: keep(loft, 2) });
