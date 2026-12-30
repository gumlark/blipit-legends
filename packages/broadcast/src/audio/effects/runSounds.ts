import { addNoise, finish, silence } from "./dsp";
import type { Recipe } from "./recipe";

/** Six strides on dirt. */
export const steps: Recipe = (rate, noise) => {
  const out = silence(1.5, rate);
  for (let i = 0; i < 6; i++) {
    const at = 0.02 + i * 0.235 + noise() * 0.012;
    const gain = 0.7 + noise() * 0.3;
    addNoise(out, rate, noise, { at, attack: 0.004, decay: 0.09, low: 60, high: 420, gain });
    addNoise(out, rate, noise, {
      at: at + 0.012,
      attack: 0.008,
      decay: 0.07,
      low: 900,
      high: 3800,
      gain: gain * 0.35,
    });
  }
  return finish(out, rate, 0.5);
};

export const slide: Recipe = (rate, noise) => {
  const out = silence(0.95, rate);
  addNoise(out, rate, noise, { at: 0, attack: 0.03, decay: 0.3, low: 60, high: 260, gain: 0.8 });
  // Dirt is many small scrapes, not one hiss.
  for (let i = 0; i < 90; i++) {
    const at = noise() ** 1.6 * 0.8;
    addNoise(out, rate, noise, {
      at,
      attack: 0.004,
      decay: 0.05 + noise() * 0.05,
      low: 500 + noise() * 900,
      high: 2200 + noise() * 3200,
      gain: 0.32 * (1 - at) * (0.4 + noise()),
    });
  }
  return finish(out, rate, 0.55);
};
