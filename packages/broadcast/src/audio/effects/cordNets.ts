import { addNoise, finish, silence } from "./dsp";

type Recipe = (rate: number, noise: () => number) => Float32Array;

/**
 * Takes the hiss off. `addNoise` fades so slowly above its band that a rustle of cord still sounds
 * like chain link. This one falls away three times as fast.
 */
const muffle = (out: Float32Array, rate: number, hz: number): Float32Array => {
  const smooth = 1 - Math.exp((-2 * Math.PI * hz) / rate);
  for (let pass = 0; pass < 3; pass++) {
    let last = 0;
    out.forEach((value, i) => {
      last += (value - last) * smooth;
      out[i] = last;
    });
  }
  return out;
};

/**
 * A ball into the net behind home plate, soft cord that hangs from cables: a muffled whump as it
 * gives way, then a short rustle as it swings back. Cord doesn't ring, so there is no tone in it.
 */
export const screenNet: Recipe = (rate, noise) => {
  const out = silence(0.75, rate);
  // A little higher than a real one, so that the speaker of a phone can still play it.
  const give = { at: 0, attack: 0.012, decay: 0.26 + noise() * 0.06 };
  addNoise(out, rate, noise, { ...give, low: 110, high: 420, gain: 1 });
  const cord = { at: 0.03, attack: 0.03, decay: 0.38 + noise() * 0.08 };
  addNoise(out, rate, noise, { ...cord, low: 500, high: 1800, gain: 0.5 });
  const back = { at: 0.13 + noise() * 0.05, attack: 0.09, decay: 0.32 };
  addNoise(out, rate, noise, { ...back, low: 400, high: 1500, gain: 0.14 });
  return finish(muffle(out, rate, 1500), rate, 0.6);
};

/**
 * The loose net of the cage in batting practice: only the rustle. The bat is right in front of it,
 * and a whump just after the crack made the bat sound hollow.
 */
export const cageNet: Recipe = (rate, noise) => {
  const out = silence(0.4, rate);
  const cloth = { at: 0, attack: 0.02, decay: 0.2 + noise() * 0.05 };
  addNoise(out, rate, noise, { ...cloth, low: 600, high: 1800, gain: 1 });
  addNoise(out, rate, noise, { ...cloth, at: 0.05, decay: 0.26, low: 450, high: 1400, gain: 0.4 });
  return finish(muffle(out, rate, 1900), rate, 0.5);
};

/** The padding on the low wall under that net: a short, dull thud. */
export const padding: Recipe = (rate, noise) => {
  const out = silence(0.3, rate);
  addNoise(out, rate, noise, { at: 0, attack: 0.004, decay: 0.18, low: 90, high: 450, gain: 1 });
  return finish(muffle(out, rate, 1100), rate, 0.65);
};
