import type { Blow } from "./blow";
import type { Mode } from "./dsp";

/** Makes the samples of a sound. The same `noise` and the same `blow` make the same ones. */
export type Recipe = (rate: number, noise: () => number, blow: Blow) => Float32Array;

/** Slightly different wood, leather and dirt each time. */
export const vary = (modes: readonly Mode[], noise: () => number, amount = 0.05): Mode[] =>
  modes.map(({ hz, decay, level }) => ({
    hz: hz * (1 + (noise() - 0.5) * amount),
    decay,
    level: level * (0.8 + noise() * 0.4),
  }));
