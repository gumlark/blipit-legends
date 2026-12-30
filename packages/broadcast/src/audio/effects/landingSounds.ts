import { between } from "./blow";
import { addModes, addNoise, finish, muffle, silence } from "./dsp";
import type { Recipe } from "./recipe";
import { vary } from "./recipe";

// How loud each of these is comes from how fast the ball gets there, in `ballLands`.

/** A ball into the turf: short, soft and dull, with hardly a brush of the blades unless it skids. */
export const grass: Recipe = (rate, noise, { hard, brush }) => {
  const out = silence(0.25, rate);
  const thud = { at: 0, attack: 0.007, decay: 0.12 + noise() * 0.03 };
  addNoise(out, rate, noise, { ...thud, low: 120, high: between(330, 450, hard), gain: 1 });
  addNoise(out, rate, noise, {
    ...{ at: 0.01, attack: 0.02, decay: between(0.12, 0.17, brush) },
    ...{ low: 600, high: 1600, gain: between(0.12, 0.3, brush) },
  });
  const heard = between(700, 1000, hard);
  return finish(muffle(out, rate, heard), rate, 0.45);
};

/** Harder than turf, and a little of it sprays, more when the ball skids. */
export const dirt: Recipe = (rate, noise, { hard, brush }) => {
  const out = silence(0.3, rate);
  const thud = { at: 0, attack: 0.004, decay: 0.12 + noise() * 0.03 };
  addNoise(out, rate, noise, { ...thud, low: 140, high: between(400, 650, hard), gain: 1 });
  const spray = { at: 0.015, attack: 0.02, decay: 0.16 + noise() * 0.05 };
  const gain = between(0.2, 0.45, brush);
  addNoise(out, rate, noise, { ...spray, low: 900, high: 2200, gain });
  const heard = between(950, 1500, hard);
  return finish(muffle(out, rate, heard), rate, 0.55);
};

/** Padding on boards: the harder it is hit, the more of the boards. */
export const wall: Recipe = (rate, noise, { hard, brush }) => {
  const out = silence(0.6, rate);
  const thud = { at: 0, attack: between(0.005, 0.002, hard), decay: between(0.1, 0.16, hard) };
  addNoise(out, rate, noise, { ...thud, low: 50, high: between(400, 700, hard), gain: 1 });
  const boards = [
    { hz: 74, decay: 0.3, level: 1 },
    { hz: 131, decay: 0.2, level: 0.7 },
  ];
  const modes = vary(boards, noise, 0.15);
  addModes(out, rate, { at: 0, modes, gain: 0.7 * between(0.4, 1, hard) * (1 - 0.7 * brush) });
  if (hard < 1) muffle(out, rate, between(450, 6000, hard));
  return finish(out, rate, 0.75);
};

/** The back of a plastic seat, and then the one next to it. */
export const seats: Recipe = (rate, noise) => {
  const out = silence(0.4, rate);
  [0, 0.11 + noise() * 0.05].forEach((at, i) => {
    const gain = 1 / (1 + 2 * i);
    addNoise(out, rate, noise, { at, attack: 0.001, decay: 0.02, low: 250, high: 2200, gain });
    const shell = [
      { hz: 310, decay: 0.05, level: 0.8 },
      { hz: 740, decay: 0.035, level: 0.6 },
      { hz: 1390, decay: 0.02, level: 0.3 },
    ];
    addModes(out, rate, { at, modes: vary(shell, noise, 0.15), gain: gain * 0.5 });
  });
  return finish(out, rate, 0.6);
};
