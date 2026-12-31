import type { Outcome } from "./battingRound";

/** Swings at the right time that somebody may need, before the lesson goes on anyway. */
const TRIES = 3;

/** Where somebody is in their first lesson: watching, swinging in time, or swinging up and down. */
export interface LessonAt {
  step: "watch" | "swing" | "height" | "over";
  /** Pitches of this step that came to nothing. */
  tries: number;
  /** What went wrong with the last one. */
  went: "early" | "late" | "none" | null;
}

export const FIRST_LESSON: LessonAt = { step: "watch", tries: 0, went: null };

/**
 * After a pitch of the lesson. Swinging in time comes before swinging up or down, so it goes on
 * only once the bat has met the ball, or after a few tries, or nobody would get out of it.
 */
export const lessonAfter = (
  { step, tries }: LessonAt,
  last: Pick<Outcome, "off" | "touched"> | null,
): LessonAt => {
  if (step === "watch") return { step: "swing", tries: 0, went: null };
  if (step !== "swing") return { step: "over", tries: 0, went: null };
  if (last?.touched) return { step: "height", tries: 0, went: null };
  const off = last?.off ?? null;
  const went = off === null ? "none" : off < 0 ? "early" : "late";
  const isLast = tries + 1 >= TRIES;
  return { step: isLast ? "height" : "swing", tries: tries + 1, went };
};

const GREEN = "when the box turns thick green";

export const lessonWords = (
  { step, tries, went }: LessonAt,
  { touches, flicks }: { touches: boolean; flicks: boolean },
): string | null => {
  if (step === "over") return null;
  if (step === "watch") return "Just watch: the box fills up as the ball comes.";
  if (step === "swing") {
    if (went === "early") return `A bit too soon. Swing ${GREEN}.`;
    if (went === "late") return `A bit too late. Swing as soon as the box turns thick green.`;
    return touches ? `Tap anywhere to swing ${GREEN}.` : `Click or press Space to swing ${GREEN}.`;
  }
  const height = touches
    ? flicks
      ? "Flick up as you swing for a fly ball, or down for a grounder."
      : "Pause to choose whether your taps swing up, straight or down."
    : `Hold the up arrow for a fly ball or the down arrow for a grounder.${flicks ? " A flick with the mouse works too." : ""}`;
  return tries > 0 ? `The timing will come with practice. ${height}` : height;
};
