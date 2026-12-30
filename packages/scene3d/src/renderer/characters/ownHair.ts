import people from "./people.json";

type Light = readonly [r: number, g: number, b: number];

/**
 * Cropped hair lets the scalp shine through, so its photograph says little about how it would grow.
 * These were matched by eye to each man's eyebrows and beard, in linear light.
 */
const GROWN: Readonly<Record<string, Light>> = {
  "military-male-04": [0.012, 0.008, 0.006],
  "business-male-04": [0.045, 0.024, 0.013],
  "business-male-07": [0.045, 0.024, 0.013],
  "male-adult-03": [0.05, 0.028, 0.016],
  "male-adult-16": [0.19, 0.105, 0.05],
  "male-adult-15": [0.005, 0.004, 0.003],
  "pilot-male-02": [0.11, 0.095, 0.082],
};

/** The color that somebody's own hair and beard grow in, in linear light. */
export const ownHair = (face: string): Light => {
  const known = GROWN[face];
  if (known) return known;
  const [r, g, b] = (people.find((one) => one.face === face) ?? people[0]).hair;
  return [r, g, b];
};
