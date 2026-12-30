import { drawKit, type KitShade } from "@blipit/league";
import { Color } from "three";

import type { Physique } from "../../motion/physique";
import type { CharacterSpec } from "../types";
import { Casting, type Look } from "./casting";
import { ownHair } from "./ownHair";
import people from "./people.json";
import { trait } from "./traits";

/** How one person looks. The same all game: it is saved, or comes from their id, body and team. */
export interface Identity extends Omit<Look, "kit"> {
  /** Uniform scale relative to the 1.83 m reference athlete. */
  scale: number;
  /** Blend amounts for the shape targets in the model files. */
  shapes: Record<string, number>;
  /** Bare arms, matched to the face. */
  skin: number;
  /** What hair and a beard grow in when he has chosen their style. */
  hair: number;
  /** The beard drawn on his face, close to the hair on his head. */
  drawnBeard: number;
  highSocks: boolean;
  sleeves: "bare" | "both";
  battingGloves: boolean;
  battingGloveShade: KitShade;
  shoeShade: KitShade;
  leather: number;
  /** How long he has had his glove, 0 to 1. Nobody plays with a new one. */
  gloveAge: number;
  /** The rawhide in his glove, and the second leather of a mitt that has two. */
  laces: number;
  bat: number;
}

/** His arms and hands. The cheeks alone are paler: a studio's lamps shone on them. */
const armsOf = (face: string, tint: number): number => {
  const [r, g, b] = people.find((p) => p.face === face)!.arms;
  return new Color(r * tint, g * tint, b * tint).getHex();
};
const hairOf = (face: string): number => {
  const [r, g, b] = people.find((p) => p.face === face)!.hair;
  return new Color(r, g, b).multiplyScalar(0.8).getHex();
};
const grownOf = (face: string): number => new Color(...ownHair(face)).multiplyScalar(0.8).getHex();
const hexOf = (color: string): number => parseInt(color.slice(1), 16);

const RAWHIDE = { pale: 0xc49a63, tan: 0x9c6a38, brown: 0x3b2114, black: 0x1d1a19 };

/** Most laces stand out from their glove. A few are cut from much the same hide. */
const lacesOf = (leather: number, choice: number): number => {
  const [red, green, blue] = [leather >> 16, (leather >> 8) & 255, leather & 255];
  const isDark = red + green + blue < 200;
  if (choice > 0.8)
    return new Color(leather).lerp(new Color(RAWHIDE.pale), isDark ? 0.12 : 0.3).getHex();
  if (isDark) return choice < 0.45 ? RAWHIDE.pale : RAWHIDE.tan;
  return choice < 0.4 ? RAWHIDE.black : RAWHIDE.brown;
};

/** The bat somebody without a saved one brings to the plate, and leaves on the grass. */
export const batColorOf = (id: string): number => hexOf(drawKit(id).batColor);

/**
 * How long the hair is that grows on some men when their hat comes off. Two were photographed in
 * one, and the long hair of the third is only whole below it.
 */
const GROWS: Readonly<Record<string, number>> = {
  "male-adult-15": 0.05,
  "pilot-male-02": 0.05,
  "sports-male-03": 0.6,
};
const featuresOf = (
  { face, features }: Look,
  head: CharacterSpec["head"] | undefined,
): Look["features"] =>
  head === "none" && !features?.hair && face in GROWS
    ? { ...features, hair: "straight", hairLength: GROWS[face] }
    : features;

const AVERAGE: Physique = { height: 1, heavy: 0, lean: 0, power: 0.12 };

export const createIdentity = (
  spec: Pick<CharacterSpec, "id" | "kind" | "physique"> & Partial<Pick<CharacterSpec, "head">>,
  look: Look = new Casting().lookOf(spec),
): Identity => {
  const { id, kind, physique = AVERAGE } = spec;
  const { height, ...shapes } = physique;
  const { face, tint, beard, features, kit = drawKit(id) } = look;
  // Known by what is saved with him, so that he takes his own glove along to another team.
  const glove = [face, kit.gloveColor].join();
  const hair = grownOf(face);
  const dye = features?.beardColor ?? features?.hairColor;
  return {
    scale: height,
    shapes,
    face,
    tint,
    beard,
    features: featuresOf(look, spec.head),
    skin: armsOf(face, tint),
    hair,
    // Only a choice about hair touches it: a wider jaw doesn't.
    drawnBeard: dye ? hexOf(dye) : features?.hair ? hair : hairOf(face),
    highSocks: kind === "player" && kit.highSocks,
    sleeves: kind === "player" && kit.longSleeves ? "both" : "bare",
    battingGloves: kit.battingGloves,
    battingGloveShade: kit.battingGloveShade,
    shoeShade: kit.shoeShade,
    leather: hexOf(kit.gloveColor),
    laces: lacesOf(hexOf(kit.gloveColor), trait(glove, "laces")),
    gloveAge: 0.25 + 0.75 * trait(glove, "glove age"),
    bat: hexOf(kit.batColor),
  };
};
