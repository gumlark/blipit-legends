import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import type { Sounding } from "../sounding";
import type { Stage } from "../stage";
import { renderFieldSound, SOUND_IDS, TAKES } from "./fieldSounds";

/** Bat, glove, wall and dirt, synthesized once per take and reused. */
export interface FieldPlayer {
  play(sound: SoundId, at: Vec3 | null, gain: number, seconds?: number): void;
}

/** Lengths this close together sound the same, and are rendered only once. */
const LENGTH_STEP = 0.02;

export const createFieldPlayer = (
  ctx: BaseAudioContext,
  stage: Stage,
  sounding: Sounding,
): FieldPlayer => {
  const takes = new Map<string, AudioBuffer>();
  const counts = new Map<SoundId, number>();

  const take = (sound: SoundId, index: number, length?: number): AudioBuffer => {
    const steps = length === undefined ? undefined : Math.max(1, Math.round(length / LENGTH_STEP));
    const key = `${sound}|${index}|${steps ?? ""}`;
    const ready = takes.get(key);
    if (ready) return ready;
    const samples = renderFieldSound(sound, index, ctx.sampleRate, steps && steps * LENGTH_STEP);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    takes.set(key, buffer);
    return buffer;
  };
  // The first take of each is made up front, so nothing is computed at the moment of contact.
  SOUND_IDS.forEach((sound) => take(sound, 0));

  return {
    play: (sound, at, gain, length) => {
      const count = counts.get(sound) ?? 0;
      counts.set(sound, count + 1);
      const source = ctx.createBufferSource();
      source.buffer = take(sound, count % TAKES, length);
      const { node, seconds } = stage.place(at);
      sounding.start(source, { gain, destination: node, when: ctx.currentTime + seconds });
    },
  };
};
