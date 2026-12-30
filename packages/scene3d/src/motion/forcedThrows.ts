import type { ForcedThrow } from "./forcedThrow";
import fastball from "./throws/fastball.json";

/** Throws that came out of forces, by the name that a recorded pitch gives them. */
export const FORCED = {
  "forces-fastball": fastball as unknown as ForcedThrow,
} as const satisfies Record<string, ForcedThrow>;
