import { pitchAnchor } from "./comparison.mjs";

/** @typedef {import("./camera.mjs").Moment} Moment */
/** @typedef {import("./camera.mjs").Lens} Lens */
/** @typedef {"day"|"sunset"|"night"} Light */

export const fps = 30;
export const firstFrame = 180;
export const endFrame = 900;
export const widths = [3840, 2560, 1920, 1280];

/** @type {readonly (readonly [Moment, Lens, Light])[]} */
const cuts = [
  ["pitch", "play", "day"],
  ["bat", "close", "day"],
  ["run", "move", "sunset"],
  ["catch", "play", "night"],
  ["force", "close", "night"],
  ["bounce", "detail", "sunset"],
];

/** @param {number} frame Absolute frame in the 30-second comparison. */
export function shotFor(frame) {
  if (!Number.isInteger(frame) || frame < firstFrame || frame >= endFrame)
    throw Error("Frame outside the pilot segment");
  const index = frame - firstFrame;
  const [moment, lens, light] = cuts[Math.floor(index / 120)];
  const j = index % 120;
  return { frame, j, moment, lens, light, offset: (j - 60) / 12, pts: frame / fps };
}

/**
 * Reject mismatched anchors and out-of-range samples, including invalid clock data.
 * @param {Moment} moment
 * @param {number} tick
 * @param {number} force
 * @param {number} time
 * @param {number} duration
 * @param {ReadonlyArray<readonly [number,number]>} windows
 */
export function checkSample(moment, tick, force, time, duration, windows) {
  const fixed = { pitch: pitchAnchor, bat: 0, run: force - 50, force };
  if (moment !== "catch" && moment !== "bounce" && tick !== fixed[moment])
    throw Error("Unexpected fixture anchor");
  if (!Number.isFinite(tick) || !Number.isFinite(time) || !(time >= 0 && time <= duration))
    throw Error("Sample outside script");
  if (windows.some(([start, end]) => !(start <= time && time <= end)))
    throw Error("Actor outside visibility window");
}

/**
 * @param {number} width
 * @param {number[][]} sizes
 */
export function checkSize(width, sizes) {
  if (
    !widths.includes(width) ||
    !sizes.length ||
    sizes.some(([w, h]) => w !== width || h !== (width * 9) / 16)
  )
    throw Error("Unexpected native drawing buffer");
}
