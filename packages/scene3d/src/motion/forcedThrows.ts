import type { ForcedThrow } from "./forcedThrow";
import curveball from "./throws/curveball.json";
import fastball from "./throws/fastball.json";
import overhandFastball from "./throws/overhand-fastball.json";
import sidearmFastball from "./throws/sidearm-fastball.json";
import submarineFastball from "./throws/submarine-fastball.json";

/** Throws that came out of forces, by the name that a recorded pitch gives them. */
export const FORCED = {
  "forces-fastball": fastball as unknown as ForcedThrow,
  "forces-curveball": curveball as unknown as ForcedThrow,
  "forces-overhand-fastball": overhandFastball as unknown as ForcedThrow,
  "forces-sidearm-fastball": sidearmFastball as unknown as ForcedThrow,
  "forces-submarine-fastball": submarineFastball as unknown as ForcedThrow,
} as const satisfies Record<string, ForcedThrow>;
