import type { SoundId } from "@blipit/scene3d/timeline/types";

import { createNoise } from "../variety";
import type { Mode } from "./dsp";
import { addModes, addNoise, finish, silence } from "./dsp";
import { air, effort } from "./pitchSounds";

type Recipe = (rate: number, noise: () => number) => Float32Array;

/** Slightly different wood, leather and dirt each time. */
const vary = (modes: readonly Mode[], noise: () => number, amount = 0.05): Mode[] =>
  modes.map(({ hz, decay, level }) => ({
    hz: hz * (1 + (noise() - 0.5) * amount),
    decay,
    level: level * (0.8 + noise() * 0.4),
  }));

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

const steps = (rate: number, noise: () => number): Float32Array => {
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

const RECIPES: Record<SoundId, Recipe> = {
  bat_solid: (rate, noise) => {
    const out = silence(0.4, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.0003,
      decay: 0.018,
      low: 700,
      high: 9000,
      gain: 1,
    });
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.001,
      decay: 0.05,
      low: 90,
      high: 500,
      gain: 0.8,
    });
    addModes(out, rate, { at: 0, modes: vary(BARREL, noise), gain: 0.8 });
    // The crack comes back off the seats.
    addNoise(out, rate, noise, {
      at: 0.14,
      attack: 0.01,
      decay: 0.2,
      low: 500,
      high: 2500,
      gain: 0.07,
    });
    return finish(out, rate, 0.95);
  },
  bat_weak: (rate, noise) => {
    const out = silence(0.35, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.0005,
      decay: 0.014,
      low: 300,
      high: 4000,
      gain: 0.7,
    });
    addModes(out, rate, { at: 0, modes: vary(HANDLE, noise), gain: 0.8 });
    return finish(out, rate, 0.7);
  },
  bat_foul: (rate, noise) => {
    const out = silence(0.25, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.0003,
      decay: 0.012,
      low: 1200,
      high: 9000,
      gain: 0.8,
    });
    addModes(out, rate, { at: 0, modes: vary(BARREL.slice(2), noise, 0.16), gain: 0.55 });
    return finish(out, rate, 0.68);
  },
  bat_bunt: (rate, noise) => {
    const out = silence(0.22, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.001,
      decay: 0.02,
      low: 150,
      high: 1800,
      gain: 0.7,
    });
    addModes(out, rate, { at: 0, modes: vary(HANDLE, noise).slice(1), gain: 0.5 });
    return finish(out, rate, 0.5);
  },
  /** Only air. It is loudest as the barrel comes round, a moment after the bat starts. */
  bat_miss: (rate, noise) => {
    const out = silence(0.32, rate);
    const swish = { at: 0, attack: 0.07, decay: 0.16 };
    addNoise(out, rate, noise, { ...swish, low: 250, high: 1100, gain: 0.8 });
    addNoise(out, rate, noise, {
      ...swish,
      at: 0.02,
      attack: 0.05,
      low: 900,
      high: 3200,
      gain: 0.5,
    });
    return finish(out, rate, 0.6);
  },
  glove_pop: (rate, noise) => {
    const out = silence(0.3, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.0006,
      decay: 0.03,
      low: 350,
      high: 3600,
      gain: 1,
    });
    addNoise(out, rate, noise, { at: 0, attack: 0.002, decay: 0.08, low: 70, high: 320, gain: 1 });
    addModes(out, rate, {
      at: 0,
      modes: vary(
        [
          { hz: 210, decay: 0.07, level: 0.6 },
          { hz: 640, decay: 0.035, level: 0.5 },
        ],
        noise,
        0.2,
      ),
      gain: 0.6,
    });
    addNoise(out, rate, noise, {
      at: 0.09,
      attack: 0.01,
      decay: 0.14,
      low: 300,
      high: 1800,
      gain: 0.05,
    });
    return finish(out, rate, 0.8);
  },
  glove_catch: (rate, noise) => {
    const out = silence(0.2, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.001,
      decay: 0.035,
      low: 250,
      high: 2200,
      gain: 0.8,
    });
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.003,
      decay: 0.06,
      low: 70,
      high: 260,
      gain: 0.7,
    });
    return finish(out, rate, 0.5);
  },
  /**
   * Loose netting that gives way and swallows the ball: a rustle. No thump, which right after the
   * crack of a bat made the bat sound hollow, and nothing that rings.
   */
  net: (rate, noise) => {
    const out = silence(0.4, rate);
    const cloth = { at: 0, attack: 0.02, decay: 0.12 + noise() * 0.04 };
    addNoise(out, rate, noise, { ...cloth, low: 700, high: 2600, gain: 1 });
    addNoise(out, rate, noise, { ...cloth, at: 0.05, decay: 0.2, low: 500, high: 1600, gain: 0.4 });
    return finish(out, rate, 0.5);
  },
  backstop: (rate, noise) => {
    const out = silence(0.8, rate);
    addNoise(out, rate, noise, { at: 0, attack: 0.002, decay: 0.12, low: 60, high: 500, gain: 1 });
    for (let i = 0; i < 14; i++) {
      const at = 0.01 + noise() ** 2 * 0.45;
      const modes = [
        { hz: 1900 + noise() * 2600, decay: 0.06, level: 0.5 },
        { hz: 4200 + noise() * 2400, decay: 0.04, level: 0.3 },
      ];
      addModes(out, rate, { at, modes, gain: 0.22 * (1 - at) });
    }
    return finish(out, rate, 0.65);
  },
  /** A ball into the turf: short, soft and dull. */
  grass: (rate, noise) => {
    const out = silence(0.25, rate);
    addNoise(out, rate, noise, { at: 0, attack: 0.003, decay: 0.05, low: 130, high: 700, gain: 1 });
    const blades = { at: 0.004, attack: 0.01, decay: 0.07 };
    addNoise(out, rate, noise, { ...blades, low: 900, high: 2600, gain: 0.18 });
    return finish(out, rate, 0.6);
  },
  /** Harder than turf, and a little of it sprays. */
  dirt: (rate, noise) => {
    const out = silence(0.3, rate);
    addNoise(out, rate, noise, {
      at: 0,
      attack: 0.001,
      decay: 0.03,
      low: 160,
      high: 1100,
      gain: 1,
    });
    const spray = { at: 0.012, attack: 0.015, decay: 0.09 + noise() * 0.04 };
    addNoise(out, rate, noise, { ...spray, low: 1200, high: 3200, gain: 0.22 });
    return finish(out, rate, 0.6);
  },
  /** The back of a plastic seat, and then the one next to it. */
  seats: (rate, noise) => {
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
  },
  wall: (rate, noise) => {
    const out = silence(0.6, rate);
    addNoise(out, rate, noise, { at: 0, attack: 0.002, decay: 0.16, low: 50, high: 700, gain: 1 });
    addModes(out, rate, {
      at: 0,
      modes: vary(
        [
          { hz: 74, decay: 0.3, level: 1 },
          { hz: 131, decay: 0.2, level: 0.7 },
        ],
        noise,
        0.15,
      ),
      gain: 0.7,
    });
    return finish(out, rate, 0.75);
  },
  /** A ball on the bars of a mask: a hard clank that the pads and the head behind it choke at once. */
  mask: (rate, noise) => {
    const out = silence(0.3, rate);
    const knock = { at: 0, attack: 0.0004 };
    addNoise(out, rate, noise, { ...knock, decay: 0.012, low: 900, high: 7000, gain: 0.8 });
    addNoise(out, rate, noise, { ...knock, decay: 0.045, low: 110, high: 600, gain: 0.8 });
    const bars = [
      { hz: 860, decay: 0.05, level: 0.7 },
      { hz: 1730, decay: 0.06, level: 0.6 },
      { hz: 2940, decay: 0.045, level: 0.45 },
      { hz: 4620, decay: 0.03, level: 0.25 },
    ];
    addModes(out, rate, { at: 0, modes: vary(bars, noise, 0.18), gain: 0.6 });
    return finish(out, rate, 0.75);
  },
  slide: (rate, noise) => {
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
  },
  run_steps: steps,
  bat_drop: (rate, noise) => {
    const out = silence(0.7, rate);
    [0, 0.13, 0.21, 0.26].forEach((at, i) => {
      const gain = 0.8 / (i + 1);
      addNoise(out, rate, noise, { at, attack: 0.002, decay: 0.05, low: 80, high: 600, gain });
      const modes = vary(HANDLE, noise, 0.25).map((mode) => ({ ...mode, hz: mode.hz * 1.25 }));
      addModes(out, rate, { at, modes, gain: gain * 0.5 });
    });
    return finish(out, rate, 0.45);
  },
  pitch_effort: effort,
  pitch_hiss: air,
};

export const TAKES = 4;
export const SOUND_IDS = Object.keys(RECIPES) as SoundId[];

/** One take of a field sound as raw samples. Same arguments, same sound. */
export const renderFieldSound = (sound: SoundId, take: number, rate: number): Float32Array =>
  RECIPES[sound](rate, createNoise(`${sound}|${take}`));
