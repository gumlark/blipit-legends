import { between } from "./blow";
import type { Mode } from "./dsp";
import { addModes, addNoise, finish, silence } from "./dsp";
import type { Recipe } from "./recipe";
import { vary } from "./recipe";

/** Ash and maple: bending modes low down, the barrel's "crack" between 1 and 4 kHz. */
const BARREL: readonly Mode[] = [
  { hz: 172, decay: 0.09, level: 0.35 },
  { hz: 590, decay: 0.07, level: 0.4 },
  { hz: 1240, decay: 0.055, level: 0.75 },
  { hz: 2050, decay: 0.045, level: 0.8 },
  { hz: 3120, decay: 0.032, level: 0.55 },
  { hz: 4380, decay: 0.022, level: 0.3 },
];
const HANDLE: readonly Mode[] = [
  { hz: 168, decay: 0.2, level: 0.8 },
  { hz: 545, decay: 0.15, level: 0.7 },
  { hz: 1130, decay: 0.07, level: 0.4 },
];

/** Below this the wood bends as a whole. The best spot of a bat is where that hardly happens. */
const BENDS = 1000;
/** How much more it bends, and how much longer that goes on, by the hands and at the tip. */
const HUM = { hands: { level: 1.3, decay: 1.3 }, tip: { level: 0.7, decay: 0.6 } };

/**
 * A bat that meets a ball. Hard and square it is the full crack. Softer it is duller, a ball that is
 * only brushed is a thin tick, and one off the best spot loses the crack and leaves the wood humming.
 */
export const crack: Recipe = (rate, noise, { hard, brush, miss }) => {
  const out = silence(0.4, rate);
  const off = Math.abs(miss);
  // The bright part of it goes first when the bat gets less of the ball.
  const bright = hard ** 3;
  const hum = miss < 0 ? HUM.hands : HUM.tip;
  addNoise(out, rate, noise, {
    ...{ at: 0, attack: 0.0003, decay: between(0.018, 0.01, brush) },
    low: between(700, 1200, brush),
    high: between(1600, 9000, bright) * (1 - 0.4 * off),
    gain: 1,
  });
  addNoise(out, rate, noise, {
    ...{ at: 0, attack: 0.001, decay: 0.05, low: 90, high: 500 },
    gain: 0.8 * hard * (1 - 0.8 * brush),
  });
  const modes = vary(BARREL, noise).map(({ hz, decay, level }) =>
    hz < BENDS
      ? {
          hz,
          decay: decay * (1 + hum.decay * off),
          level: level * (1 + hum.level * off) * (1 - 0.7 * brush),
        }
      : {
          hz,
          decay: decay * (1 - 0.4 * brush),
          level: level * (1 - 0.65 * off) * between((BENDS / hz) ** 1.4, 1, bright),
        },
  );
  addModes(out, rate, { at: 0, modes, gain: 0.8 });
  // The crack comes back off the seats.
  addNoise(out, rate, noise, {
    ...{ at: 0.14, attack: 0.01, decay: 0.2, low: 500, high: 2500 },
    gain: 0.07 * hard * (1 - brush) * (1 - off),
  });
  return finish(out, rate, 0.95 * between(0.45, 1, hard) * (1 - 0.3 * brush) * (1 - 0.25 * off));
};

/** For a bat that nobody measured. */
export const weak: Recipe = (rate, noise) => {
  const out = silence(0.35, rate);
  addNoise(out, rate, noise, {
    ...{ at: 0, attack: 0.0005, decay: 0.014, low: 300, high: 4000, gain: 0.7 },
  });
  addModes(out, rate, { at: 0, modes: vary(HANDLE, noise), gain: 0.8 });
  return finish(out, rate, 0.7);
};

export const foul: Recipe = (rate, noise) => {
  const out = silence(0.25, rate);
  addNoise(out, rate, noise, {
    ...{ at: 0, attack: 0.0003, decay: 0.012, low: 1200, high: 9000, gain: 0.8 },
  });
  addModes(out, rate, { at: 0, modes: vary(BARREL.slice(2), noise, 0.16), gain: 0.55 });
  return finish(out, rate, 0.68);
};

export const bunt: Recipe = (rate, noise) => {
  const out = silence(0.22, rate);
  addNoise(out, rate, noise, {
    ...{ at: 0, attack: 0.001, decay: 0.02, low: 150, high: 1800, gain: 0.7 },
  });
  addModes(out, rate, { at: 0, modes: vary(HANDLE, noise).slice(1), gain: 0.5 });
  return finish(out, rate, 0.5);
};

/** Only air. It is loudest as the barrel comes round, a moment after the bat starts. */
export const swish: Recipe = (rate, noise) => {
  const out = silence(0.32, rate);
  const air = { at: 0, attack: 0.07, decay: 0.16 };
  addNoise(out, rate, noise, { ...air, low: 250, high: 1100, gain: 0.8 });
  addNoise(out, rate, noise, { ...air, at: 0.02, attack: 0.05, low: 900, high: 3200, gain: 0.5 });
  return finish(out, rate, 0.6);
};

export const drop: Recipe = (rate, noise) => {
  const out = silence(0.7, rate);
  [0, 0.13, 0.21, 0.26].forEach((at, i) => {
    const gain = 0.8 / (i + 1);
    addNoise(out, rate, noise, { at, attack: 0.002, decay: 0.05, low: 80, high: 600, gain });
    const modes = vary(HANDLE, noise, 0.25).map((mode) => ({ ...mode, hz: mode.hz * 1.25 }));
    addModes(out, rate, { at, modes, gain: gain * 0.5 });
  });
  return finish(out, rate, 0.45);
};
