import * as React from "react";

import { useLocalStorage } from "usehooks-ts";

import { levelOf } from "../utils/ladder";
import type { Family } from "../utils/pitches";
import { isFamily } from "../utils/pitches";
import { type Height, HEIGHTS } from "../utils/words";

/** Who was picked last, by id. Any of them may be gone by now. */
export interface Picked {
  teamId?: string;
  batterId?: string;
}

/** The hand that the pitchers throw with. */
export type Throws = "R" | "L";

export interface BattingSettings {
  throws: Throws;
  /** How far up the ladder of speeds this player has come. */
  level: number;
  /** Good hits bring the next level. Otherwise it stays until somebody changes it. */
  climbs: boolean;
  family: Family;
  /** The first lesson is over, or was skipped. */
  taught: boolean;
  picked: Picked;
  /** The finger also says where the swing goes, up or down. Otherwise `height` does. */
  flicks: boolean;
  height: Height;
  /** The strike zone is drawn. */
  box: boolean;
  /** The outline of the zone fills up until it is time to swing. */
  timing: boolean;
  /** After a swing, when and where the bat met the ball. */
  meters: boolean;
  /** The way of the finger is drawn. */
  swipe: boolean;
  /** The keys are named at the bottom, or what a finger can do for whoever has none. */
  keys: boolean;
}

const NEW: BattingSettings = {
  throws: "R",
  level: 0,
  climbs: true,
  family: "mix",
  taught: false,
  picked: {},
  flicks: true,
  height: "level",
  box: true,
  timing: true,
  meters: true,
  swipe: true,
  keys: true,
};

/** Kept on this device only, and apart from everything about real games. */
export const useBattingSettings = (
  temporary = false,
): [BattingSettings, (patch: Partial<BattingSettings>) => void] => {
  const [stored, setStored] = useLocalStorage<Partial<BattingSettings> | null>(
    "battingPractice",
    null,
  );
  const settings = React.useMemo(
    (): BattingSettings => ({
      throws: stored?.throws === "L" ? "L" : NEW.throws,
      level: levelOf(stored?.level),
      climbs: stored?.climbs !== false,
      family: isFamily(stored?.family) ? stored.family : NEW.family,
      taught: stored?.taught === true,
      picked: stored?.picked ?? NEW.picked,
      flicks: stored?.flicks !== false,
      height: HEIGHTS.find(({ value }) => value === stored?.height)?.value ?? NEW.height,
      box: stored?.box !== false,
      timing: stored?.timing !== false,
      meters: stored?.meters !== false,
      swipe: stored?.swipe !== false,
      keys: stored?.keys !== false,
    }),
    [stored],
  );
  const update = React.useCallback(
    (patch: Partial<BattingSettings>) => setStored((before) => ({ ...before, ...patch })),
    [setStored],
  );
  // Lessons and automatic promotions are local to an experimental round.
  const [session, setSession] = React.useState(settings);
  const revise = React.useCallback(
    (patch: Partial<BattingSettings>) => setSession((before) => ({ ...before, ...patch })),
    [],
  );
  return temporary ? [session, revise] : [settings, update];
};

export type ButtonSide = "off" | "left" | "right";
const SIDES: readonly unknown[] = ["off", "left", "right"] satisfies ButtonSide[];

/** Where the button for swinging is. Most people tap the picture and need none. */
export const useButtonSide = (): [ButtonSide, (side: ButtonSide) => void] => {
  const [stored, setStored] = useLocalStorage<ButtonSide>("practiceButton", "off");
  return [SIDES.includes(stored) ? stored : "off", setStored];
};
