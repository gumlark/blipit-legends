import { PLAYER_FACES, trait } from "./faces";
import type { BeardStyle, HairStyle, PlayerFeatures } from "./features";
import type { PlayerLook } from "./types";

type Odds<T> = readonly (readonly [style: T, share: number])[];

/** Close to how players in the majors wear it: mostly short, and most with some beard. */
const HAIR: Odds<HairStyle> = [
  ["straight", 0.52],
  ["buzz", 0.18],
  ["curly", 0.17],
  ["ponytail", 0.08],
  ["shaved", 0.05],
];
const COILED_HAIR: Odds<HairStyle> = [
  ["buzz", 0.36],
  ["curly", 0.32],
  ["dreadlocks", 0.2],
  ["shaved", 0.12],
];
const BEARDS: Odds<BeardStyle> = [
  ["stubble", 0.26],
  ["shaved", 0.24],
  ["short", 0.16],
  ["goatee", 0.13],
  ["full", 0.08],
  ["mustache", 0.07],
  ["chinstrap", 0.04],
  ["long", 0.02],
];

const draw = <T>(odds: Odds<T>, value: number): T => {
  let left = value;
  for (const [style, share] of odds) if ((left -= share) < 0) return style;
  return odds[0][0];
};

/** Most have it just below the cap, some on the neck and a few on the shoulders. */
const lengthOf = (hair: HairStyle, value: number): number => {
  if (hair === "dreadlocks" || hair === "ponytail") return 0.2 + 0.6 * value;
  return value < 0.7 ? value * 0.3 : 0.21 + (value - 0.7) * 1.8;
};

const drawHair = (id: string, face: string): PlayerFeatures => {
  const coiled = PLAYER_FACES.find((one) => one.face === face)?.coiled;
  const hair = draw(coiled ? COILED_HAIR : HAIR, trait(id, "haircut"));
  const isShort = hair === "shaved" || hair === "buzz";
  const hairLength = Math.round(lengthOf(hair, trait(id, "hair-length")) * 20) / 20;
  return {
    hair,
    ...(!isShort && { hairLength }),
    beard: draw(BEARDS, trait(id, "beard-style")),
  };
};

/** Whether somebody chose anything about their hair or beard, or they were given some. */
export const hasChosenHair = ({ features = {} }: PlayerLook): boolean => {
  const { hair, hairLength, hairColor, beard, beardColor } = features;
  return [hair, hairLength, hairColor, beard, beardColor].some((choice) => choice !== undefined);
};

/**
 * Gives somebody hair and a beard, once in their life. They follow from the player's id and face,
 * so it doesn't matter who does it, or how often it is tried.
 *
 * Whoever has hair or a beard that somebody chose keeps them. `groomed` says that it was done, or
 * a player whose hair was put back to that of the photo by hand would be given new hair again.
 */
export const groom = (id: string, look: PlayerLook): PlayerLook => {
  if (look.groomed) return look;
  if (hasChosenHair(look)) return { ...look, groomed: true };
  return { ...look, features: { ...look.features, ...drawHair(id, look.face) }, groomed: true };
};
