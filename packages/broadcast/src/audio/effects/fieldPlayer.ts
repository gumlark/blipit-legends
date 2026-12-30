import type { Vec3 } from "@blipit/scene3d/field/geometry";
import type { Touch } from "@blipit/scene3d/timeline/types";

import type { Sounding } from "../sounding";
import type { Stage } from "../stage";
import type { Lasting, StadiumAudio } from "../types";
import { type Blow, blowOf, isSquare } from "./blow";
import type { MadeSound } from "./fieldSounds";
import { MEASURED, renderFieldSound, SOUND_IDS, TAKES } from "./fieldSounds";
import { startIncoming } from "./incoming";
import { isKnock } from "./knocks";

/** Bat, glove, wall and dirt, synthesized once per take and reused. */
export interface FieldPlayer {
  /**
   * Makes the sounds of a play before they are heard, one at a time so that no picture waits for
   * them. A newer play takes the place of what is still to be made.
   */
  prepare: StadiumAudio["prepareSounds"];
  dispose(): void;
  play(sound: MadeSound, at: Vec3 | null, gain: number, seconds?: number, touch?: Touch): Lasting;
}

/** Far out, and heard after it is seen. */
const LATE: ReadonlySet<MadeSound> = new Set(["pole", "pole_bright", "pole_screen"]);
/** Seconds in which a sound that is cut short fades, so that it doesn't click. */
const ENDS = 0.02;
/** How many sounds of particular blows are kept. More than any play has. */
const KEPT = 60;
/** Milliseconds between two that are made ahead: a picture or so. */
const APART = 20;
/** How much slower or faster the air goes round for the next pitch, so that no two are the same. */
const AIR_SPEEDS = [1, 1.05, 0.96, 1.02];

export const createFieldPlayer = (
  ctx: BaseAudioContext,
  stage: Stage,
  sounding: Sounding,
): FieldPlayer => {
  const takes = new Map<string, AudioBuffer>();
  const counts = new Map<MadeSound, number>();

  const blows = new Map<string, AudioBuffer>();

  /** A square blow is what the sounds without one are made for. */
  const keyOf = (sound: MadeSound, index: number, blow: Blow | null) =>
    [sound, index, ...(blow ? [blow.hard, blow.brush, blow.miss] : [])].join("|");
  const metBy = (sound: MadeSound, touch?: Touch): readonly [MadeSound, Blow | null] => {
    const blow = touch ? blowOf(sound, touch) : null;
    return blow && isSquare(blow) ? [MEASURED[sound] ?? sound, null] : [sound, blow];
  };
  const readyOf = (sound: MadeSound, index: number, blow: Blow | null) =>
    (blow ? blows : takes).get(keyOf(sound, index, blow));

  const take = (sound: MadeSound, index: number, blow: Blow | null = null): AudioBuffer => {
    const key = keyOf(sound, index, blow);
    const kept = blow ? blows : takes;
    const ready = kept.get(key);
    if (ready) return ready;
    const [oldest] = blows.keys();
    if (blow && blows.size >= KEPT) blows.delete(oldest!);
    const samples = renderFieldSound(sound, index, ctx.sampleRate, blow);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    kept.set(key, buffer);
    return buffer;
  };
  // The first take of each is made up front, so nothing is computed at the moment of contact.
  SOUND_IDS.forEach((sound) => take(sound, 0));

  /** The next take of it. Of a rare blow any that was made ahead: none is late for variety. */
  const nextTake = (sound: MadeSound, count: number, blow: Blow | null): AudioBuffer => {
    for (let i = 0; blow && i < TAKES; i++) {
      const ready = readyOf(sound, (count + i) % TAKES, blow);
      if (ready) return ready;
    }
    return take(sound, count % TAKES, blow);
  };

  let toMake: (readonly [MadeSound, number, Blow | null])[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const makeNext = () => {
    toMake = toMake.filter((next) => !readyOf(...next));
    const next = toMake.shift();
    if (next) take(...next);
    timer = toMake.length ? setTimeout(makeNext, APART) : undefined;
  };
  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    toMake = [];
  };

  return {
    prepare: (cues, after = -Infinity) => {
      stop();
      const heard = new Map(counts);
      const coming = cues.filter((cue) => cue.kind === "sound").filter(({ t }) => t > after);
      toMake = coming.flatMap(({ sound, touch }) => {
        // Those are recorded.
        if (isKnock(sound)) return [];
        const count = heard.get(sound) ?? 0;
        heard.set(sound, count + 1);
        const [made, blow] = metBy(sound, touch);
        const next = [made, count % TAKES, blow] as const;
        // One that is there already counts as new, so that the others don't push it out.
        const ready = blow && readyOf(...next);
        if (ready && blows.delete(keyOf(...next))) blows.set(keyOf(...next), ready);
        return [next];
      });
      if (toMake.length) timer = setTimeout(makeNext, 0);
    },
    dispose: stop,
    play: (sound, at, gain, lasts, touch) => {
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
      const [made, blow] = metBy(sound, touch);
      source.buffer = nextTake(made, count, blow);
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
