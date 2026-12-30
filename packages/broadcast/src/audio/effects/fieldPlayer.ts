import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import type { Sounding } from "../sounding";
import type { Stage } from "../stage";
import type { Lasting } from "../types";
import { renderFieldSound, SOUND_IDS, TAKES } from "./fieldSounds";
import { startIncoming } from "./incoming";

/** Bat, glove, wall and dirt, synthesized once per take and reused. */
export interface FieldPlayer {
  play(sound: SoundId, at: Vec3 | null, gain: number, seconds?: number): Lasting;
}

/** Far out, and heard after it is seen. */
const LATE: ReadonlySet<SoundId> = new Set(["pole", "pole_bright", "pole_screen"]);
/** Seconds in which a sound that is cut short fades, so that it doesn't click. */
const ENDS = 0.02;
/** How much slower or faster the air goes round for the next pitch, so that no two are the same. */
const AIR_SPEEDS = [1, 1.05, 0.96, 1.02];

export const createFieldPlayer = (
  ctx: BaseAudioContext,
  stage: Stage,
  sounding: Sounding,
): FieldPlayer => {
  const takes = new Map<string, AudioBuffer>();
  const counts = new Map<SoundId, number>();

  const take = (sound: SoundId, index: number): AudioBuffer => {
    const key = `${sound}|${index}`;
    const ready = takes.get(key);
    if (ready) return ready;
    const samples = renderFieldSound(sound, index, ctx.sampleRate);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    takes.set(key, buffer);
    return buffer;
  };
  // The first take of each is made up front, so nothing is computed at the moment of contact.
  SOUND_IDS.forEach((sound) => take(sound, 0));

  return {
    play: (sound, at, gain, lasts) => {
      const count = counts.get(sound) ?? 0;
      counts.set(sound, count + 1);
      const source = ctx.createBufferSource();
      const { node, seconds } = LATE.has(sound) ? stage.placeFar(at) : stage.place(at);
      const out = { gain, destination: node, when: ctx.currentTime + seconds };
      if (sound === "pitch_hiss") {
        source.buffer = take(sound, 0);
        source.playbackRate.value = AIR_SPEEDS[count % AIR_SPEEDS.length]!;
        return startIncoming(ctx, { ...out, air: source, sounding, seconds: lasts });
      }
      source.buffer = take(sound, count % TAKES);
      const level = sounding.start(source, out);
      return {
        lasts: (left) => {
          const until = ctx.currentTime + Math.max(0, left);
          level.gain.setTargetAtTime(0, until, ENDS / 4);
          source.stop(until + ENDS);
        },
      };
    },
  };
};
