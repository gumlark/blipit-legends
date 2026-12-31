import { hypot } from "../math";
import { LEG } from "./field";
import type { Hill } from "./solid";

const FOOT = LEG / 90;
/** Ten inches, by the rules. */
const HEIGHT = (10 / 12) * FOOT;
const RUBBER = 60.5 * FOOT;
/** The middle is 18 inches in front of the rubber. */
const MIDDLE = -(RUBBER - 1.5 * FOOT);
const RADIUS = 9 * FOOT;
/** Metres from its foot to where a side without a level top would end. */
const SIDE = 1.95;
/** Metres over which the level part around the rubber runs into the slope. */
const BLEND = 0.6;

/** 0 to 1, starting and ending gently. */
const ease = (k: number): number => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};

/** Metres that the ground of the mound is higher than the field. The app draws the same. */
export const moundHeight = (x: number, z: number): number => {
  const out = hypot(x, z - MIDDLE);
  if (out >= RADIUS) return 0;
  // Level around the rubber, then down about an inch per foot.
  const off = Math.max(0, Math.abs(x) - 0.76, Math.abs(z + RUBBER) - 0.45);
  return HEIGHT * Math.max(ease((RADIUS - out) / SIDE), ease(1 - off / BLEND));
};

/** The pitcher's mound. */
export const MOUND: Hill = {
  middle: { x: 0, y: 0, z: MIDDLE },
  radius: RADIUS,
  heightAt: moundHeight,
};
