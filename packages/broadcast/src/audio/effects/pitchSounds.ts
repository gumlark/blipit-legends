import { addNoise, finish, silence } from "./dsp";

/** Seconds from the hand to the plate, about, for a hiss that nobody gave a length. */
export const USUAL_FLIGHT = 0.45;
/** The ball is past, and the sound of it with it. */
export const PASSES = 0.05;
/** Longer than any pitch, slow ones in practice too, so that it is never heard to go round. */
const AIR_LASTS = 3;
/** Air rushing past sounds of nothing below this. */
const LOWEST = 650;

/**
 * Air rushing past the ball, all of it even: `startIncoming` gives it a shape. It must not beat. A
 * flutter for the seams sounded like the rotor of a drone as soon as a pitch came in slowly.
 */
export const air = (rate: number, noise: () => number): Float32Array => {
  const out = silence(AIR_LASTS, rate);
  const smooth = 1 - Math.exp((-2 * Math.PI * LOWEST) / rate);
  let deep = 0;
  for (let i = 0; i < out.length; i++) {
    const any = noise() * 2 - 1;
    deep += (any - deep) * smooth;
    out[i] = any - deep;
  }
  return finish(out, rate, 0.45);
};

/** What a pitcher puts into it: a short breath let go, and the sleeve as the arm comes through. */
export const effort = (rate: number, noise: () => number): Float32Array => {
  const out = silence(0.32, rate);
  const breath = { at: 0, attack: 0.035, decay: 0.2 + noise() * 0.05 };
  addNoise(out, rate, noise, { ...breath, low: 260, high: 620, gain: 1 });
  addNoise(out, rate, noise, { ...breath, low: 1000, high: 1900, gain: 0.45 });
  const arm = { at: 0.03 + noise() * 0.01, attack: 0.02, decay: 0.06 };
  addNoise(out, rate, noise, { ...arm, low: 700, high: 3000, gain: 0.5 });
  return finish(out, rate, 0.45);
};
