import { addNoise, finish, muffle, silence } from "./dsp";

type Recipe = (rate: number, noise: () => number) => Float32Array;

/** A ball into the turf: short, soft and dull, with hardly a brush of the blades. */
export const grass: Recipe = (rate, noise) => {
  const out = silence(0.25, rate);
  const thud = { at: 0, attack: 0.007, decay: 0.12 + noise() * 0.03 };
  addNoise(out, rate, noise, { ...thud, low: 120, high: 450, gain: 1 });
  addNoise(out, rate, noise, {
    ...{ at: 0.01, attack: 0.02, decay: 0.12 },
    ...{ low: 600, high: 1600, gain: 0.12 },
  });
  return finish(muffle(out, rate, 1000), rate, 0.45);
};

/** Harder than turf, and a little of it sprays. */
export const dirt: Recipe = (rate, noise) => {
  const out = silence(0.3, rate);
  const thud = { at: 0, attack: 0.004, decay: 0.12 + noise() * 0.03 };
  addNoise(out, rate, noise, { ...thud, low: 140, high: 650, gain: 1 });
  const spray = { at: 0.015, attack: 0.02, decay: 0.16 + noise() * 0.05 };
  addNoise(out, rate, noise, { ...spray, low: 900, high: 2200, gain: 0.2 });
  return finish(muffle(out, rate, 1500), rate, 0.55);
};
