import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import type { ClipLibrary } from "../clips";
import type { Sounding } from "../sounding";
import type { Stage } from "../stage";

/**
 * Real baseballs, each kind eight times in one recording and in this order. A knock that was only
 * computed sounded like a ping-pong ball. The times match scripts/broadcast/audio/knocks.py.
 */
const KNOCKS = ["ball_knock", "bucket_knock", "basket_knock"] as const;
const TIMES = 8;
const SLOT = 0.3;
const LASTS = 0.2;
/** How loud the first knock is where it starts. Some browsers put a little silence before it. */
const STARTS = 0.02;
/** Balls hit each other on another spot every time, a little duller or brighter. */
const SPOTS = [1, 1.07, 0.95, 1.03, 0.92] as const;

export type Knock = (typeof KNOCKS)[number];
export const isKnock = (sound: SoundId): sound is Knock =>
  (KNOCKS as readonly SoundId[]).includes(sound);

/** The balls that the coach pours out. Nothing is heard until the recording has arrived. */
export const createKnockPlayer = (
  ctx: BaseAudioContext,
  clips: ClipLibrary,
  stage: Stage,
  sounding: Sounding,
) => {
  const counts = new Map<Knock, number>();
  let starts: number | null = null;
  return (sound: Knock, at: Vec3 | null, gain: number): void => {
    const buffer = clips.get("ball_knocks");
    if (!buffer) return;
    starts ??= Math.max(0, buffer.getChannelData(0).findIndex((v) => Math.abs(v) > STARTS)) / buffer.sampleRate; // prettier-ignore
    const count = counts.get(sound) ?? 0;
    counts.set(sound, count + 1);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = SPOTS[count % SPOTS.length]!;
    const { node, seconds } = stage.place(at);
    const from = starts + (KNOCKS.indexOf(sound) * TIMES + (count % TIMES)) * SLOT;
    const when = ctx.currentTime + seconds;
    sounding.start(source, { gain, destination: node, when, part: { from, seconds: LASTS } });
  };
};
