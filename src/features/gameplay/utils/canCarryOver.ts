import type { State } from "@feat/gameplay/context/gameStateTypes";

const SIDES = [0, 1] as const;

/** Nine hitters, not counting a bench player who is pitching, and somebody to pitch. */
const isComplete = (state: State, side: 0 | 1): boolean => {
  const batters = state.lineupOrder?.[side] ?? [];
  const bench = state.rosterBench?.[side] ?? [];
  const out = state.substitutedOut?.[side] ?? [];
  const pitcher = state.rosterPitchers?.[side]?.[state.activePitcherIdx?.[side] ?? 0];
  const able = [...batters, ...bench.filter((id) => !out.includes(id) && id !== pitcher)];
  return batters.length > 0 && new Set(able).size >= 9 && pitcher !== undefined;
};

/**
 * A snapshot needs a playable lineup and an active pitcher on both teams. Saves from
 * before February 25, 2026 omit the pitchers.
 *
 * Part of the app's first download, so nothing here may load the engine.
 */
export const canCarryOver = (state: State): boolean =>
  SIDES.every((side) => isComplete(state, side));

/**
 * Whether opening the save can fill in the players it leaves out, from the same teams on this
 * device. Opening it does the full check (`recoverMissingRoster`), because a roster can have
 * changed since.
 */
export const canFillIn = (state: State, teamIds: ReadonlySet<string>): boolean =>
  SIDES.every(
    (side) =>
      isComplete(state, side) ||
      (teamIds.has(state.teams[side]) &&
        (!state.lineupOrder?.[side]?.length || !state.rosterPitchers?.[side]?.length)),
  );
