import people from "./people.json";

type Light = readonly [r: number, g: number, b: number];

/** For the few whose photograph shows only scalp where hair would be. */
const BROWN: Light = [0.045, 0.024, 0.013];

/** The color that somebody's own hair and beard grow in, in linear light. */
export const ownHair = (face: string): Light => {
  const { hair, tone } = people.find((one) => one.face === face) ?? people[0];
  const [r, g, b] = hair;
  return r > 0.75 * tone[0] ? BROWN : [r, g, b];
};
