import { addNoise, finish, silence } from "./dsp";

/** From the hand to the plate, about, for a hiss that nobody gave a length. */
const USUAL_FLIGHT = 0.45;
/** The ball is past, and the sound of it with it. */
const PASSES = 0.05;
/** How many times nearer the ball is as it goes by the plate than when it left the hand. */
const COMES_NEARER = 9;
/** The seams flutter: beats a second, and how deep they cut into the hiss. */
const SEAMS = { hz: 74, depth: 0.28 };

/**
 * Air rushing past the ball. Nearly nothing at first, it swells as the ball comes closer, gets
 * brighter, and is loudest at `seconds`, as the ball goes by the plate.
 */
export const hiss = (
  rate: number,
  noise: () => number,
  seconds: number = USUAL_FLIGHT,
): Float32Array => {
  const out = silence(seconds + PASSES, rate);
  const seams = SEAMS.hz * (0.9 + noise() * 0.2);
  const smoothLow = 1 - Math.exp((-2 * Math.PI * 650) / rate);
  let dull = 0;
  let deep = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const along = Math.min(1, t / seconds);
    const near = 1 / (COMES_NEARER - (COMES_NEARER - 1) * along);
    const gone = Math.max(0, (t - seconds) / PASSES);
    const smoothHigh = 1 - Math.exp((-2 * Math.PI * (1500 + 3300 * near)) / rate);
    dull += (noise() * 2 - 1 - dull) * smoothHigh;
    deep += (dull - deep) * smoothLow;
    const flutter = 1 - SEAMS.depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * seams * t));
    out[i] = (dull - deep) * flutter * near * Math.min(1, t / 0.03) * (1 - gone) ** 2;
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
