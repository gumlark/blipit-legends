import { between, type Blow, SQUARE } from "./blow";
import type { Mode } from "./dsp";
import { addModes, addNoise, finish, muffle, silence } from "./dsp";
import type { Recipe } from "./recipe";
import { vary } from "./recipe";

/** What leather sounds like for a ball that comes this hard, in the order of `Blow.hard`. */
const LEATHER = [
  /** Tossed over from a few steps away. */
  {
    hard: 0,
    slap: { attack: 0.003, decay: 0.045, low: 200, high: 1100, gain: 0.7 },
    palm: { attack: 0.005, decay: 0.05, low: 80, high: 260, gain: 0.6 },
    ...{ rings: 0, back: 0, peak: 0.28 },
  },
  /** An ordinary throw. */
  {
    hard: 0.5,
    slap: { attack: 0.001, decay: 0.035, low: 250, high: 2200, gain: 0.8 },
    palm: { attack: 0.003, decay: 0.06, low: 70, high: 260, gain: 0.7 },
    ...{ rings: 0, back: 0, peak: 0.5 },
  },
  /** A fastball. */
  {
    hard: 1,
    slap: { attack: 0.0006, decay: 0.03, low: 350, high: 3600, gain: 1 },
    palm: { attack: 0.002, decay: 0.08, low: 70, high: 320, gain: 1 },
    ...{ rings: 0.6, back: 0.05, peak: 0.8 },
  },
] as const;
type Leather = (typeof LEATHER)[number];
type Burst = Record<"attack" | "decay" | "low" | "high" | "gain", number>;

const leatherAt = (hard: number) => {
  const [to, from]: Leather[] = hard > 0.5 ? [LEATHER[2], LEATHER[1]] : [LEATHER[1], LEATHER[0]];
  const k = (hard - from!.hard) / (to!.hard - from!.hard);
  const mix = (a: number, b: number) => (k === 0 ? a : between(a, b, k));
  const burst = (a: Burst, b: Burst): Burst => ({
    attack: mix(a.attack, b.attack),
    decay: mix(a.decay, b.decay),
    low: mix(a.low, b.low),
    high: mix(a.high, b.high),
    gain: mix(a.gain, b.gain),
  });
  return {
    slap: burst(from!.slap, to!.slap),
    palm: burst(from!.palm, to!.palm),
    rings: mix(from!.rings, to!.rings),
    back: mix(from!.back, to!.back),
    peak: mix(from!.peak, to!.peak),
  };
};

const PALM: readonly Mode[] = [
  { hz: 210, decay: 0.07, level: 0.6 },
  { hz: 640, decay: 0.035, level: 0.5 },
];

const glove = (rate: number, noise: () => number, { hard, brush }: Blow): Float32Array => {
  const { slap, palm, rings, back, peak } = leatherAt(hard);
  const out = silence(rings > 0 ? 0.3 : 0.2, rate);
  addNoise(out, rate, noise, { at: 0, ...slap });
  // One that glances off never gets to the palm.
  addNoise(out, rate, noise, { at: 0, ...palm, gain: palm.gain * (1 - 0.7 * brush) });
  if (rings > 0) {
    addModes(out, rate, {
      ...{ at: 0, modes: vary(PALM, noise, 0.2), gain: rings * (1 - brush) },
    });
    addNoise(out, rate, noise, {
      ...{ at: 0.09, attack: 0.01, decay: 0.14, low: 300, high: 1800, gain: back },
    });
  }
  return finish(out, rate, peak * (1 - 0.4 * brush));
};
export const pop: Recipe = glove;
/** Nobody measured this one, so it is an ordinary throw. */
export const caught: Recipe = (rate, noise, blow) =>
  glove(rate, noise, blow === SQUARE ? { ...blow, hard: 0.5 } : blow);

/** A knock on something hard with padding or a head behind it, which choke it at once. */
interface Shell {
  modes: readonly Mode[];
  /** Seconds that the knock itself lasts, and the highest pitch of the hardest one. */
  knock: number;
  high: number;
  /** How much of it is the padding, and up to which pitch. */
  pad: number;
  padHigh: number;
  peak: number;
  /** Nothing above this is left. */
  dull?: number;
}
const shell =
  ({ modes, knock, high, pad, padHigh, peak, dull }: Shell): Recipe =>
  (rate, noise, { hard, brush }) => {
    const out = silence(0.3, rate);
    const hit = { at: 0, attack: 0.0004 };
    const top = between(0.35, 1, hard);
    addNoise(out, rate, noise, { ...hit, decay: knock, low: 900, high: high * top, gain: 0.8 });
    // What only brushes it twists it: less of a thump, and it shakes a little longer.
    const inside = { ...hit, decay: 0.045, low: 110, high: padHigh };
    addNoise(out, rate, noise, { ...inside, gain: pad * (1 - 0.7 * brush) });
    const rings = vary(modes, noise, 0.18).map(({ hz, decay, level }, i) => ({
      hz,
      decay: decay * (1 + 0.5 * brush),
      level: level * between(0.6 ** i, 1, hard),
    }));
    addModes(out, rate, { at: 0, modes: rings, gain: 0.6 });
    if (dull) muffle(out, rate, dull * top);
    return finish(out, rate, peak * between(0.35, 1, hard) * (1 - 0.35 * brush));
  };

/** The bars of a mask: a hard clank. */
export const mask = shell({
  modes: [
    { hz: 860, decay: 0.05, level: 0.7 },
    { hz: 1730, decay: 0.06, level: 0.6 },
    { hz: 2940, decay: 0.045, level: 0.45 },
    { hz: 4620, decay: 0.03, level: 0.25 },
  ],
  ...{ knock: 0.012, high: 7000, pad: 0.8, padHigh: 600, peak: 0.75 },
});
/** A plastic shell with foam in it and a head: a hollow knock without any ring. */
export const helmet = shell({
  modes: [
    { hz: 430, decay: 0.05, level: 0.8 },
    { hz: 910, decay: 0.04, level: 0.7 },
    { hz: 1620, decay: 0.03, level: 0.45 },
    { hz: 2350, decay: 0.02, level: 0.2 },
  ],
  ...{ knock: 0.009, high: 4500, pad: 0.6, padHigh: 500, peak: 0.75, dull: 5000 },
});
/** Hard plastic over thick pads, strapped to a leg. */
export const shin = shell({
  modes: [
    { hz: 620, decay: 0.035, level: 0.7 },
    { hz: 1280, decay: 0.028, level: 0.55 },
    { hz: 2100, decay: 0.018, level: 0.3 },
  ],
  ...{ knock: 0.009, high: 4000, pad: 0.8, padHigh: 500, peak: 0.65, dull: 4000 },
});

/** Something soft with nothing in it that rings: a low thump under a short slap. */
interface Soft {
  thump: { decay: number; low: number; high: number };
  slap: { high: number; gain: number };
  dull: number;
  peak: number;
}
const soft =
  ({ thump, slap, dull, peak }: Soft): Recipe =>
  (rate, noise, { hard, brush }) => {
    const out = silence(0.3, rate);
    const low = { at: 0, attack: between(0.006, 0.0025, hard), gain: 1 - 0.6 * brush };
    addNoise(out, rate, noise, { ...low, ...thump });
    const cloth = { at: 0, attack: 0.002, decay: between(0.04, 0.08, brush), low: 500 };
    addNoise(out, rate, noise, { ...cloth, high: slap.high, gain: slap.gain * (0.4 + 0.6 * hard) });
    muffle(out, rate, dull * between(0.6, 1, hard));
    return finish(out, rate, peak * between(0.35, 1, hard) * (1 - 0.35 * brush));
  };

/** A ball into a shirt, a sleeve or a leg. Only the ball: nobody says ouch. */
export const body = soft({
  thump: { decay: 0.11, low: 100, high: 420 },
  slap: { high: 1500, gain: 0.35 },
  ...{ dull: 1500, peak: 0.6 },
});
/** Foam made to have the ball drop dead: deeper, longer and with more of a slap. */
export const chest = soft({
  thump: { decay: 0.16, low: 90, high: 360 },
  slap: { high: 2200, gain: 0.5 },
  ...{ dull: 2000, peak: 0.65 },
});
