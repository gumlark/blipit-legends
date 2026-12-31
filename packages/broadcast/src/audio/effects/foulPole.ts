import type { Mode } from "./dsp";
import { addModes, addNoise, finish, muffle, silence } from "./dsp";

type Recipe = (rate: number, noise: () => number) => Float32Array;

/** A tall hollow tube doesn't ring in tune: its tones lie further apart the higher they are. */
const TUBE: readonly Mode[] = [
  { hz: 196, decay: 1.5, level: 0.7 },
  { hz: 431, decay: 1.3, level: 1 },
  { hz: 778, decay: 1, level: 0.8 },
  { hz: 1216, decay: 0.7, level: 0.45 },
];
/** The tones that only a hard hit wakes. Below what hurts the ears. */
const BRIGHT: readonly Mode[] = [
  { hz: 1735, decay: 0.75, level: 1 },
  { hz: 2310, decay: 0.55, level: 0.7 },
  { hz: 2940, decay: 0.35, level: 0.4 },
];

/** Every take is struck a little higher or lower. Two tones side by side make each one shimmer. */
const struck = (modes: readonly Mode[], noise: () => number): Mode[] =>
  modes.flatMap(({ hz, decay, level }) => {
    const own = level * (0.75 + noise() * 0.5);
    return [
      { hz, decay, level: own },
      { hz: hz * (1.004 + noise() * 0.004), decay: decay * 0.9, level: own * 0.45 },
    ];
  });

/** The steel itself: a deep clang that rings out. */
export const pole: Recipe = (rate, noise) => {
  const out = silence(1.9, rate);
  addNoise(out, rate, noise, {
    at: 0,
    attack: 0.001,
    decay: 0.05,
    low: 200,
    high: 1500,
    gain: 0.8,
  });
  muffle(out, rate, 2500);
  addModes(out, rate, { at: 0, modes: struck(TUBE, noise), gain: 0.5 });
  return finish(out, rate, 0.75);
};

/** What a hard hit adds to it. */
export const poleBright: Recipe = (rate, noise) => {
  const out = silence(1, rate);
  addModes(out, rate, { at: 0, modes: struck(BRIGHT, noise), gain: 0.5 });
  return finish(out, rate, 0.5);
};

/** The wire mesh beside the pole: it shakes in its frame and settles. */
export const poleScreen: Recipe = (rate, noise) => {
  const out = silence(0.9, rate);
  addNoise(out, rate, noise, {
    at: 0,
    attack: 0.002,
    decay: 0.14,
    low: 200,
    high: 1300,
    gain: 0.8,
  });
  muffle(out, rate, 2200);
  for (let i = 0; i < 16; i++) {
    const at = 0.005 + noise() ** 1.6 * 0.5;
    const modes = [
      { hz: 620 + noise() * 700, decay: 0.09, level: 0.6 },
      { hz: 1500 + noise() * 1300, decay: 0.07, level: 0.5 },
    ];
    addModes(out, rate, { at, modes, gain: 0.3 * (1 - 1.5 * at) });
  }
  return finish(out, rate, 0.65);
};
