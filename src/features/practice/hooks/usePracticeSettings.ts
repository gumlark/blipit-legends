import * as React from "react";

import { useLocalStorage } from "usehooks-ts";

import { levelOf } from "../utils/ladder";
import type { Family } from "../utils/pitches";
import { isFamily } from "../utils/pitches";

/** Who was picked last, by id. Any of them may be gone by now. */
export interface Picked {
  teamId?: string;
  batterId?: string;
  pitcherTeamId?: string;
  pitcherId?: string;
}

export interface BattingSettings {
  /** How far up the ladder of speeds this player has come. */
  level: number;
  family: Family;
  /** The first lesson is over, or was skipped. */
  taught: boolean;
  picked: Picked;
  /** The strike zone is drawn. */
  box: boolean;
  /** The outline of the zone fills up until it is time to swing. */
  timing: boolean;
}

const NEW: BattingSettings = {
  level: 0,
  family: "mix",
  taught: false,
  picked: {},
  box: true,
  timing: true,
};

/** Kept on this device only, and apart from everything about real games. */
export const useBattingSettings = (): [
  BattingSettings,
  (patch: Partial<BattingSettings>) => void,
] => {
  const [stored, setStored] = useLocalStorage<Partial<BattingSettings> | null>(
    "battingPractice",
    null,
  );
  const settings = React.useMemo(
    (): BattingSettings => ({
      level: levelOf(stored?.level),
      family: isFamily(stored?.family) ? stored.family : NEW.family,
      taught: stored?.taught === true,
      picked: stored?.picked ?? NEW.picked,
      box: stored?.box !== false,
      timing: stored?.timing !== false,
    }),
    [stored],
  );
  const update = React.useCallback(
    (patch: Partial<BattingSettings>) => setStored((before) => ({ ...before, ...patch })),
    [setStored],
  );
  return [settings, update];
};

/** Which hand has the main button. The same for batting and pitching. */
export const useSwappedSides = (): [swapped: boolean, swap: () => void] => {
  const [stored, setStored] = useLocalStorage<boolean>("practiceSwappedSides", false);
  const swap = React.useCallback(() => setStored((before) => before !== true), [setStored]);
  return [stored === true, swap];
};
