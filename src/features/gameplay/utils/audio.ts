export let _alertVolume = 1.0;
let musicVolume = 1;
export const getMusicVolume = (): number => musicVolume;

const level = (n: number): number => (Number.isNaN(n) ? 1 : Math.max(0, Math.min(1, n)));

export const setAlertVolume = (v: number): void => {
  _alertVolume = level(v);
};

let chimeShare = 1;
/** The broadcast's own level over all sound, on top of the alert volume. */
export const setChimeShare = (v: number): void => {
  chimeShare = level(v);
};

/**
 * INTERNAL: set/cleared only by homeMusic.ts so setMusicVolume can update it live without a
 * circular dependency. Do not use from other modules.
 */
let _homeMasterGain: GainNode | null = null;
export const _setHomeMasterGain = (g: GainNode | null): void => {
  _homeMasterGain = g;
};

export const setMusicVolume = (v: number): void => {
  musicVolume = level(v);
  // All notes in an inning break can already be scheduled when the slider moves.
  if (tune) {
    try {
      tune.master.gain.setValueAtTime(musicVolume, tune.ctx.currentTime);
    } catch {
      // The audio context can close during a route change.
    }
  }
  // Keep the home-screen music master gain in sync so volume changes apply immediately,
  // canceling any in-progress automation (e.g. fade-in ramp) so the new value takes effect.
  if (_homeMasterGain) {
    try {
      const gainParam = _homeMasterGain.gain;
      const now = _homeMasterGain.context?.currentTime ?? 0;
      if (typeof gainParam.cancelAndHoldAtTime === "function") {
        gainParam.cancelAndHoldAtTime(now);
      } else {
        gainParam.cancelScheduledValues(now);
      }
      gainParam.setValueAtTime(musicVolume, now);
    } catch {
      // AudioParam may throw if the AudioContext is closed or partially implemented — ignore.
    }
  }
};

export const getAlertVolume = (): number => _alertVolume;

/** Play a short two-note chime to alert the manager. Skips when alert volume is 0. */
export const playDecisionChime = (): void => {
  if (_alertVolume * chimeShare === 0) return;
  try {
    const AudioCtxConstructor: typeof AudioContext =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxConstructor) return;
    const ctx = new AudioCtxConstructor();

    const playNote = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.2 * _alertVolume * chimeShare, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.start(start);
      osc.stop(start + dur);
    };

    // Two ascending notes: E5 → A5
    playNote(659, ctx.currentTime, 0.22);
    playNote(880, ctx.currentTime + 0.13, 0.35);
  } catch {
    // AudioContext unavailable — silently ignore
  }
};

// Shared helper used by the fanfares below.
type Tune = { ctx: AudioContext; master: GainNode };
const makeFanfareNote = (
  { ctx, master }: Tune,
  type: OscillatorType,
  freq: number,
  start: number,
  dur: number,
  volume = 0.28,
): void => {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(master);
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.start(start);
  osc.stop(start + dur + 0.02);
};

let tune: Tune | null = null;

const startTune = (): Tune | null => {
  if (musicVolume === 0) return null;
  const Ctx: typeof AudioContext =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  stopTune();
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.connect(ctx.destination);
  master.gain.setValueAtTime(musicVolume, ctx.currentTime);
  tune = { ctx, master };
  return tune;
};

/** Cuts off the fanfare or the seventh-inning tune. */
export const stopTune = (): void => {
  void tune?.ctx.close().catch(() => {});
  tune = null;
};

/** Triumphant rising fanfare for the end of a game. Respects music volume. */
export const playVictoryFanfare = (): void => {
  try {
    const song = startTune();
    if (!song) return;
    const t = song.ctx.currentTime;
    const n = (f: number, s: number, d: number) => makeFanfareNote(song, "square", f, t + s, d);

    n(261.63, 0.0, 0.12); // C4
    n(329.63, 0.13, 0.12); // E4
    n(392.0, 0.26, 0.12); // G4
    n(523.25, 0.39, 0.45); // C5  (held)
    n(659.25, 0.6, 0.09); // E5
    n(783.99, 0.7, 0.09); // G5
    n(1046.5, 0.8, 0.55); // C6  (high finish)
  } catch {
    // The audio context can close during a route change. Music is optional.
  }
};

/** Beats a second in the song, a brisk waltz. */
const BALL_GAME_PACE = 156 / 60;
/** The first eight bars of the 1908 chorus, three beats to a bar: [MIDI note, beats]. */
const BALL_GAME: ReadonlyArray<readonly [number, number]> = [
  [60, 2], // Take
  [72, 1], // me
  [69, 1], // out
  [67, 1], // to
  [64, 1], // the
  [67, 3], // ball
  [62, 3], // game
  [60, 2], // Take
  [72, 1], // me
  [69, 1], // out
  [67, 1], // with
  [64, 1], // the
  [67, 6], // crowd
];

/** Plays the opening bars of "Take Me Out to the Ball Game" for the 7th-inning stretch.
 *  Skips when music volume is 0. */
export const play7thInningStretch = (): void => {
  try {
    const song = startTune();
    if (!song) return;
    const t = song.ctx.currentTime;
    let beat = 0;
    for (const [midi, beats] of BALL_GAME) {
      const hz = 440 * 2 ** ((midi - 69) / 12);
      const start = t + beat / BALL_GAME_PACE;
      makeFanfareNote(song, "sine", hz, start, beats / BALL_GAME_PACE, 0.22);
      beat += beats;
    }
  } catch {
    // The audio context can close during a route change. Music is optional.
  }
};
