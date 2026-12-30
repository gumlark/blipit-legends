import type { ClipLibrary } from "./clips";
import { createBed } from "./crowd/bed";
import { openContext } from "./openContext";

/** The people in the stands, heard from behind the menu, while the game itself stands still. */
export interface Murmur {
  setOn(on: boolean): void;
  /** 0–1, as the crowd's own fader. */
  setVolume(volume: number): void;
  dispose(): void;
}

/** About half as loud as the same hum during a game, which the mixer brings to 1.24. */
const QUIET = 0.6;
const FADE = 0.08;
const STOPS_AFTER_MS = 120;

/**
 * It has a clock of its own, because the game's clock stops for a pause. That way the organ and
 * the announcers go on where they were.
 */
export const createMurmur = (clips: Pick<ClipLibrary, "get">): Murmur => {
  let ctx: AudioContext | null = null;
  let fader: GainNode | null = null;
  let bed: ReturnType<typeof createBed> | null = null;
  let stopping: ReturnType<typeof setTimeout> | null = null;
  let on = false;
  let playing = false;
  let volume = 1;

  const settle = (change: Promise<void> | undefined) =>
    void Promise.resolve(change).catch(() => undefined);
  const fade = (level: number) => fader?.gain.setTargetAtTime(level, ctx!.currentTime, FADE / 4);

  const update = (): void => {
    const next = on && volume > 0;
    if (next && !ctx) {
      ctx = openContext();
      if (!ctx) return;
      fader = ctx.createGain();
      fader.gain.value = 0;
      fader.connect(ctx.destination);
      bed = createBed(ctx, clips, fader);
    }
    if (next) fade(volume * QUIET);
    if (next === playing) return;
    playing = next;
    if (stopping !== null) clearTimeout(stopping);
    stopping = null;
    if (next) {
      bed?.setRunning(true);
      settle(ctx?.resume());
      return;
    }
    fade(0);
    stopping = setTimeout(() => {
      stopping = null;
      bed?.setRunning(false);
      settle(ctx?.suspend());
    }, STOPS_AFTER_MS);
  };

  return {
    setOn: (next) => {
      on = next;
      update();
    },
    setVolume: (next) => {
      volume = next;
      update();
    },
    dispose: () => {
      if (stopping !== null) clearTimeout(stopping);
      bed?.setRunning(false);
      settle(ctx?.close());
      ctx = fader = bed = null;
      on = false;
    },
  };
};
