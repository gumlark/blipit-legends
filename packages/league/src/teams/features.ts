/**
 * What somebody chose to change about a player's face and hair. Everything is optional, and what is
 * left out stays as the picture of their face has it. So players from before look as they always
 * did, and a choice that is added later never changes anybody.
 *
 * The names are saved with players: never rename or reuse one.
 */
export const BEARD_STYLES = [
  "shaved",
  "stubble",
  "mustache",
  "goatee",
  "chinstrap",
  "short",
  "full",
  "long",
] as const;
export type BeardStyle = (typeof BEARD_STYLES)[number];

export const HAIR_STYLES = [
  "shaved",
  "buzz",
  "straight",
  "curly",
  "dreadlocks",
  "ponytail",
] as const;
export type HairStyle = (typeof HAIR_STYLES)[number];

/** Sizes that can be changed, from -1 to 1. 0 is as in the picture. */
export const FACE_SIZES = [
  "brows",
  "eyeSize",
  "eyeSpacing",
  "noseWidth",
  "noseLength",
  "mouthWidth",
  "lips",
  "jaw",
] as const;
export type FaceSize = (typeof FACE_SIZES)[number];

/** Colors are "#rrggbb". */
const FEATURE_COLORS = ["beardColor", "hairColor", "browColor", "eyeColor"] as const;
type FeatureColor = (typeof FEATURE_COLORS)[number];

export interface PlayerFeatures
  extends Partial<Record<FaceSize, number>>, Partial<Record<FeatureColor, string>> {
  beard?: BeardStyle;
  hair?: HairStyle;
  /** From 0, just below the cap, to 1, on the shoulders. Only for styles that grow long. */
  hairLength?: number;
}

/** How long hair is for whoever picked a style and no length. The editor shows it, 3D draws it. */
export const USUAL_HAIR_LENGTH = 0.3;

export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);

const within = (value: unknown, low: number, high: number): number | undefined =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(high, Math.max(low, value))
    : undefined;

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined =>
  list.find((one) => one === value);

/**
 * Reads saved or imported choices. One that makes no sense, or that only a newer version of the
 * game knows, is left out, and the others stay. Nothing chosen counts as none.
 */
export const parseFeatures = (value: unknown): PlayerFeatures | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const saved = value as Record<string, unknown>;
  const all: PlayerFeatures = {
    beard: oneOf(BEARD_STYLES, saved.beard),
    hair: oneOf(HAIR_STYLES, saved.hair),
    hairLength: within(saved.hairLength, 0, 1),
  };
  for (const name of FEATURE_COLORS) if (isHexColor(saved[name])) all[name] = saved[name];
  // Zero is the picture's own size, so it says nothing.
  for (const name of FACE_SIZES) all[name] = within(saved[name], -1, 1) || undefined;
  const chosen = Object.entries(all).filter(([, choice]) => choice !== undefined);
  return chosen.length > 0 ? Object.fromEntries(chosen) : undefined;
};
