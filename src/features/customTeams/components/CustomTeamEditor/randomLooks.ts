import { drawKit, groom, PLAYER_FACES } from "@blipit/league";

import type { PlayerLook } from "@storage/types";

import { ownHairColor, skinLight } from "./faceCatalog";
import { HAIR_COLORS, OWN_FACE, withFeatures } from "./featureChoices";
import type { LookPart } from "./playerParts";

type Options = {
  /** The faces of everybody else. A face that nobody has goes first. */
  taken?: readonly string[];
  random?: () => number;
};

const pick = <T>(list: readonly T[], random: () => number): T =>
  list[Math.min(list.length - 1, Math.floor(random() * list.length))];

const randomFace = (own: string, taken: readonly string[], random: () => number): string => {
  // Their own counts as taken as well, or a roll could change nothing.
  const worn = [...taken, own];
  const wearers = (face: string) => worn.filter((one) => one === face).length;
  const fewest = Math.min(...PLAYER_FACES.map(({ face }) => wearers(face)));
  return pick(
    PLAYER_FACES.filter(({ face }) => wearers(face) === fewest),
    random,
  ).face;
};

type Shares = Readonly<Record<string, number>>;

/**
 * Which colors go with somebody's skin and with the hair they were photographed with, by how often
 * they come up. The rest of the time they keep the color in the photograph.
 */
const DARK_SKIN: Shares = { Black: 0.25, "Dark brown": 0.05 };
const BLACK_HAIR: Shares = { Black: 0.2, "Dark brown": 0.2 };
const BROWN_HAIR: Shares = { "Dark brown": 0.2, Brown: 0.2, Blond: 0.06, Red: 0.04 };
const LIGHT_HAIR: Shares = { Blond: 0.35, Brown: 0.1, Red: 0.05 };
const GRAY_HAIR: Shares = { Gray: 0.25, "Dark brown": 0.1 };
/** Some players do color their hair. */
const DYED = 0.02;

const colorsOf = ({ face, tint }: PlayerLook): Shares => {
  const isCoiled = PLAYER_FACES.some((one) => one.face === face && one.coiled);
  if (isCoiled || skinLight(face, tint) < 0.27) return DARK_SKIN;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(ownHairColor(face).slice(at, at + 2), 16));
  if (r > 80 && r - b < 24) return GRAY_HAIR;
  if (g < 34) return BLACK_HAIR;
  return g < 80 ? BROWN_HAIR : LIGHT_HAIR;
};

const randomColor = (look: PlayerLook, random: () => number): string | undefined => {
  if (random() < DYED) return pick(HAIR_COLORS, random).value;
  let left = random();
  const [label] = Object.entries(colorsOf(look)).find(([, share]) => (left -= share) < 0) ?? [];
  return HAIR_COLORS.find((color) => color.label === label)?.value;
};

const randomHair = (look: PlayerLook, random: () => number): PlayerLook => {
  // Cuts and beards come up as often as they do for players who are made up.
  const bare = { ...look, features: undefined, groomed: undefined };
  const { hair, hairLength, beard } = groom(`roll:${random()}`, bare).features!;
  const hairColor = randomColor(look, random);
  return withFeatures(look, { hair, hairLength, hairColor, beard, beardColor: undefined });
};

/** One part of a look, rolled. Only for looks, which no game's dice depend on. */
export const rolled = (
  look: PlayerLook,
  part: LookPart,
  { taken = [], random = Math.random }: Options = {},
): PlayerLook => {
  if (part === "face") {
    // The new face brings its own eyes and nose. Hair and beard have a roll of their own.
    const { face } = look;
    return withFeatures({ ...look, face: randomFace(face, taken, random), tint: 1 }, OWN_FACE);
  }
  if (part === "hair") return randomHair(look, random);
  if (part === "gear") return { ...look, ...drawKit(`roll:${random()}`) };
  const rounded = (value: number) => Math.round(value * 100) / 100;
  return {
    ...look,
    height: rounded(173 + random() * 28),
    // Most people are near the middle.
    bulk: rounded(random() + random() - 1),
    softness: rounded(random() * 0.8),
  };
};

/** New looks for several players at once. Nobody gets the face of somebody who keeps theirs. */
export const rollMany = (
  looks: ReadonlyMap<string, PlayerLook>,
  playerIds: readonly string[],
  parts: readonly LookPart[],
  random: () => number = Math.random,
): Record<string, PlayerLook> => {
  const rolling = new Set(playerIds);
  const taken = [...looks].flatMap(([id, { face }]) => (rolling.has(id) ? [] : [face]));
  const next: Record<string, PlayerLook> = {};
  for (const id of playerIds) {
    const look = looks.get(id);
    if (!look) continue;
    next[id] = parts.reduce((so, part) => rolled(so, part, { taken, random }), look);
    taken.push(next[id].face);
  }
  return next;
};
