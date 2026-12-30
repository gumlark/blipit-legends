import { addModes, addNoise, finish, muffle, silence } from "./dsp";

type Recipe = (rate: number, noise: () => number) => Float32Array;

/** Every ball hits another spot, which sounds a little higher or lower. */
const spot = (noise: () => number) => 0.92 + noise() * 0.16;

/**
 * A ball on the wall of a plastic bucket: a dull, hollow knock that is over at once. The speaker of
 * a phone gives little of the low part, so there is some above it.
 */
export const bucketKnock: Recipe = (rate, noise) => {
  const out = silence(0.14, rate);
  const k = spot(noise);
  addNoise(out, rate, noise, {
    at: 0,
    attack: 0.002,
    decay: 0.045,
    low: 150,
    high: 1400,
    gain: 0.7,
  });
  const modes = [
    { hz: 215 * k, decay: 0.09, level: 0.7 },
    { hz: 365 * k, decay: 0.07, level: 0.5 },
    { hz: 590 * k, decay: 0.05, level: 0.25 },
  ];
  addModes(out, rate, { at: 0, modes, gain: 0.6 });
  return finish(muffle(out, rate, 1500), rate, 0.5);
};

/** On the wire of the basket, whose other balls and legs keep it from ringing. */
export const basketKnock: Recipe = (rate, noise) => {
  const out = silence(0.13, rate);
  const k = spot(noise);
  addNoise(out, rate, noise, {
    at: 0,
    attack: 0.001,
    decay: 0.03,
    low: 250,
    high: 1500,
    gain: 0.8,
  });
  const modes = [
    { hz: 480 * k, decay: 0.06, level: 0.5 },
    { hz: 910 * k, decay: 0.07, level: 0.4 },
    { hz: 1430 * k, decay: 0.05, level: 0.2 },
  ];
  addModes(out, rate, { at: 0, modes, gain: 0.5 });
  return finish(muffle(out, rate, 2200), rate, 0.45);
};

/** Leather on leather: dry, with nothing that goes on. */
export const ballKnock: Recipe = (rate, noise) => {
  const out = silence(0.08, rate);
  const k = spot(noise);
  addNoise(out, rate, noise, { at: 0, attack: 0.001, decay: 0.022, low: 300, high: 1600, gain: 1 });
  addModes(out, rate, { at: 0, modes: [{ hz: 640 * k, decay: 0.03, level: 0.5 }], gain: 0.5 });
  return finish(muffle(out, rate, 2000), rate, 0.45);
};
