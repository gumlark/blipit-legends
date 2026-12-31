import { BASES, distance, HOME } from "@blipit/scene3d/field/geometry";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { BoothBeat } from "@blipit/scene3d/timeline/types";

import type { BoothRequest, CommentaryStyle } from "../booth/types";
import { discussionTime } from "../closePitch/breakdown";
import { closeLookOf } from "../closePitch/closeLook";
import type { Clip } from "../director/Director";
import type { PlayScript } from "../timeline/playScript";

interface Broadcast {
  style: CommentaryStyle;
  rate: number;
  /** The close pitch as it will be shown again, if it will. */
  breakdown?: Clip | null;
}

const OUTS = new Set<BoothBeat>(["first_out", "second_out"]);
const AFTER_PLAY = new Set<BoothBeat>(["result", "aftermath", "breakdown", "verdict", "final"]);

/** Planning and playback must agree, including an early obsolete cue with the same beat name. */
export const mayCallAt = (beat: BoothBeat, t: number, revealAt: number) =>
  t >= revealAt || !AFTER_PLAY.has(beat);

/** Use the picture up to the cue, never the runner's eventual destination. A catch
 * cue follows the glove by 0.15 s. The runner must start beside the bag and be
 * visibly heading to the next one over those frames. */
const taggingAt = ({ actors }: PlayScript, now: number): BoothRequest["tagging"] => {
  for (const bag of [2, 1, 0] as const) {
    const actor = actors.find(({ role }) => role === `runner_${bag + 1}`);
    if (!actor) continue;
    const from = sampleRoot(actor, now - 0.15).at;
    const to = sampleRoot(actor, now).at;
    const next = BASES[bag + 1] ?? HOME;
    if (distance(from, BASES[bag]) <= 0.7 && distance(from, next) - distance(to, next) >= 0.1)
      return bag === 2 ? "home" : "next";
  }
  return undefined;
};

/** The booth's run-down for one play: what to talk about, when, and how long there is. */
export const boothRequests = (
  script: PlayScript,
  { style, rate, breakdown = null }: Broadcast,
): BoothRequest[] => {
  // A stale cue after a revised play must not put its result on the air early.
  const beats = script.cues
    .filter((c) => c.kind === "booth")
    .filter(({ t, beat }) => mayCallAt(beat, t, script.revealAt));
  const { event, hit, revealAt, significance } = script;
  const close = closeLookOf(event);
  const known = { event, style, significance, ...(close ? { close } : {}) };
  const live = beats.map(({ t, beat }, i): BoothRequest => {
    // How long he talks as the ball is hit must not tell that somebody will be out.
    const next = beats.slice(i + 1).find((later) => beat !== "contact" || !OUTS.has(later.beat));
    const until = next?.t ?? script.duration + 2;
    const isPublic = t >= revealAt;
    return {
      ...(isPublic ? known : { event, style, significance: 0 }),
      ...(beat === "caught" ? { tagging: taggingAt(script, t) } : {}),
      beat,
      presented: isPublic ? event.after : event.before,
      available: Math.max(0, until - t) / rate,
      ...(next?.beat === "windup" && { beforePitch: true }),
      // How the out was made is not known before it is.
      ...(hit && beat !== "windup"
        ? { ball: t < revealAt && beat !== "caught" ? { ...hit, fielder: null, great: null } : hit }
        : {}),
      ...(isPublic && breakdown ? { shownAgain: true } : {}),
    };
  });
  if (!breakdown) return live;
  const time = discussionTime(breakdown);
  return [
    ...live,
    ...(["breakdown", "verdict"] as const).map(
      (beat): BoothRequest => ({
        ...known,
        beat,
        presented: event.after,
        available: time[beat],
        shownAgain: true,
      }),
    ),
  ];
};
