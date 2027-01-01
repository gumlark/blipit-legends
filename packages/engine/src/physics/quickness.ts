import type { BodyMeasurements } from "../contract";
import { clamp, keep } from "../math";

/** The average of 272 generated batters: kilograms, and how much of them isn't fat. */
const [WEIGHT, LEAN] = [89.8, 78.9];

/**
 * How well somebody gets his own weight going, stops it and turns it, 1 for the average player. It
 * says nothing about his top speed, which is his rating's.
 *
 * Strength grows with the cross-section of the muscles, so with the lean weight to the power of 2/3,
 * and has to move all of him. That takes 111 kg about 4% longer over 10 m than 93 kg. Rugby union
 * forwards and backs of those weights need 1.87 and 1.77 s, 6% apart, partly because backs also have
 * the higher top speed (Brazier et al. 2020, "Anthropometric and Physiological Characteristics of
 * Elite Male Rugby Athletes"). The share of fat is an estimate from the drawn build.
 */
export const quicknessOf = (fit?: BodyMeasurements): number => {
  const kg = fit?.weightKg;
  if (!kg || kg < 0 || !Number.isFinite(kg)) return 1;
  const softness = fit.softness ?? 0.2;
  const lean = kg * (0.92 - 0.2 * clamp(Number.isFinite(softness) ? softness : 0.2, 0, 0.8));
  return keep(clamp((twoThirds(lean / LEAN) * WEIGHT) / kg, 0.8, 1.2), 3);
};

/** x to the power of 2/3, by Newton's method, for x near 1. */
const twoThirds = (x: number): number => {
  let root = 1;
  for (let i = 0; i < 12; i++) root -= (root - x / (root * root)) / 3;
  return root * root;
};
