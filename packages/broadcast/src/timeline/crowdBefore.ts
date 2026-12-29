import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

import type { ScriptDraft } from "./scriptDraft";

/** What the stands do before anybody can know how a play ends. */

const LOUD = 0.7;
const TENSE = 0.55;
/** The home fans lean in and clap, mostly from their seats. */
const SOFT = 0.3;
/** A lead that one swing with men on can wipe out. */
const CLOSE_RUNS = 3;

/**
 * How loudly the stands wait for the next pitch, or 0 when it is a pitch like any other. It goes
 * by what the scoreboard shows, so it never says how the play ends.
 */
export const tension = ({
  outs,
  strikes,
  inning,
  score: [away, home],
  baseLayout: [, second, third],
  atBat,
}: Pick<State, "outs" | "strikes" | "inning" | "score" | "baseLayout" | "atBat">): number => {
  const threat = Boolean(second || third);
  const twoOuts = outs === 2;
  const twoStrikes = strikes === 2;
  if (Math.abs(away - home) <= CLOSE_RUNS) {
    if (inning >= 9 && twoOuts) return LOUD;
    if (inning >= 7 && twoOuts && (threat || twoStrikes)) return LOUD;
    // A rally can last many pitches, so it leaves room to get louder.
    if (inning >= 8 && threat) return twoStrikes ? LOUD : TENSE;
  }
  if (threat && twoStrikes) return TENSE;
  // Their own pitcher is one strike from getting out of the inning.
  return atBat === 0 && twoOuts && twoStrikes ? SOFT : 0;
};

/** The noise before a pitch. A throw to a base gets the same, or its silence would announce it. */
export const crowdWaits = (draft: ScriptDraft, before: State, ready: number): void => {
  const intensity = tension(before);
  if (intensity > 0)
    draft.cue({
      ...{ t: Math.max(0, ready - 1), kind: "crowd", reaction: "anticipate", intensity },
      favors: null,
    });
};

/** Metres a second and degrees from which a drive looks as if it could leave the park. */
const DRIVE = { speed: 42, angle: 18 };

/** Whether a ball draws a gasp off the bat: by how it left the bat, never by who gets to it. */
export const looksDeep = ({ contact, recorded }: PitchEvent): boolean => {
  if (contact === "deep_fly" || contact === "medium_fly") return true;
  const launch = recorded?.launch;
  return (
    contact === "line_drive" &&
    Boolean(launch && launch.speed >= DRIVE.speed && launch.angle >= DRIVE.angle)
  );
};
