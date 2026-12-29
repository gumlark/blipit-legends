import {
  BEARD_STYLES,
  type BeardStyle,
  FACE_SIZES,
  HAIR_STYLES,
  type HairStyle,
  parseFeatures,
  type PlayerFeatures,
  type PlayerLook,
} from "@blipit/league";

/** `look` with some choices changed. `undefined` goes back to what the picture of the face has. */
export const withFeatures = (look: PlayerLook, patch: PlayerFeatures): PlayerLook => {
  const { features: before, ...rest } = look;
  const features = parseFeatures({ ...before, ...patch });
  return features ? { ...rest, features } : rest;
};

/** What a face has of its own, so that another face can come without it. */
export const OWN_FACE: PlayerFeatures = {
  ...Object.fromEntries(FACE_SIZES.map((name) => [name, undefined])),
  eyeColor: undefined,
  browColor: undefined,
};

type Named<T extends string> = readonly { value: T | "own"; label: string }[];

const HAIR_NAMES: Record<HairStyle, string> = {
  shaved: "Shaved",
  buzz: "Buzz cut",
  straight: "Straight",
  curly: "Curly",
  dreadlocks: "Dreadlocks",
  ponytail: "Ponytail",
};
const BEARD_NAMES: Record<BeardStyle, string> = {
  shaved: "Shaved",
  stubble: "Stubble",
  mustache: "Mustache",
  goatee: "Goatee",
  chinstrap: "Chinstrap",
  short: "Short",
  full: "Full",
  long: "Long",
};
export const HAIR_CHOICES: Named<HairStyle> = [
  { value: "own", label: "Own" },
  ...HAIR_STYLES.map((value) => ({ value, label: HAIR_NAMES[value] })),
];
export const BEARD_CHOICES: Named<BeardStyle> = [
  { value: "own", label: "Own" },
  ...BEARD_STYLES.map((value) => ({ value, label: BEARD_NAMES[value] })),
];

/** Styles that can grow down the neck. */
const GROWS: ReadonlySet<HairStyle> = new Set(["straight", "curly", "dreadlocks", "ponytail"]);
export const canGrow = (hair: HairStyle | undefined): boolean => Boolean(hair && GROWS.has(hair));
/** How long such hair is until somebody picks a length. The 3D players have the same. */
export const USUAL_LENGTH = 0.3;

type Dye = { value: string; label: string };
const swatch = ({ value, label }: Dye) => ({ value, label, color: value });
export const HAIR_COLORS = [
  { value: "#17120f", label: "Black" },
  { value: "#3a2519", label: "Dark brown" },
  { value: "#6b4427", label: "Brown" },
  { value: "#7d3a1d", label: "Red" },
  { value: "#b98f52", label: "Blond" },
  { value: "#8d8780", label: "Gray" },
].map(swatch);
export const EYE_COLORS = [
  { value: "#4a2c17", label: "Brown" },
  { value: "#7a5a2c", label: "Hazel" },
  { value: "#4d7a3a", label: "Green" },
  { value: "#3a6ea5", label: "Blue" },
  { value: "#77848c", label: "Gray" },
].map(swatch);
