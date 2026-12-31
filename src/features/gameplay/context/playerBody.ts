import { type Body, drawBody } from "@blipit/league";
import { generateRoster } from "@shared/utils/roster";

import type { State } from "./gameStateTypes";

type Side = 0 | 1;

/** The largest rating adjustment a player can have. */
const FULL = 20;

export const SMALLEST_CM = 160;
export const LARGEST_CM = 215;

/** The position on the team sheet, which moving someone around mid-game does not change. */
const listedAt = (state: State, side: Side, id: string): string => {
  if (state.rosterPitchers?.[side]?.includes(id)) return "P";
  return (
    state.playerOverrides?.[side]?.[id]?.position ??
    generateRoster(state.teams[side]).batters.find((p) => p.id === id)?.position ??
    ""
  );
};

/** What his team says he measures, within what can be drawn. */
const measured = (state: State, side: Side, id: string): number | undefined => {
  const height = state.playerOverrides?.[side]?.[id]?.physical?.heightCm;
  if (height === undefined || !Number.isFinite(height)) return undefined;
  return Math.max(SMALLEST_CM, Math.min(LARGEST_CM, height));
};

/** The body of a player whose team didn't save one, drawn from his id and his ratings. */
export const bodyFromId = (state: State, side: Side, id: string): Body => {
  const mods = state.resolvedMods?.[side]?.[id];
  const { powerMod = 0, speedMod = 0, velocityMod = 0, staminaMod = 0 } = mods ?? {};
  const body = drawBody(id, {
    position: listedAt(state, side, id),
    power: powerMod / FULL,
    speed: speedMod / FULL,
    velocity: velocityMod / FULL,
    stamina: staminaMod / FULL,
  });
  return { ...body, height: measured(state, side, id) ?? body.height };
};

/**
 * How tall he is, in centimetres. The engine and the picture both go by this: where a pitcher lets
 * go of the ball depends on it, and his drawn hand has to be there.
 */
export const heightOf = (state: State, side: Side, id: string): number =>
  measured(state, side, id) ?? bodyFromId(state, side, id).height;
