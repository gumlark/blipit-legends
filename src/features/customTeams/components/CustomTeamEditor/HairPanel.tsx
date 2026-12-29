import * as React from "react";

import {
  type BeardStyle,
  type HairStyle,
  type PlayerFeatures,
  type PlayerLook,
  USUAL_HAIR_LENGTH,
} from "@blipit/league";

import { RangeRow, SwatchesRow } from "./controls";
import { ControlNote } from "./controlStyles";
import { hasOwnBeard, ownHairColor } from "./faceCatalog";
import { BEARD_CHOICES, canGrow, HAIR_CHOICES, HAIR_COLORS, withFeatures } from "./featureChoices";
import { PickRow } from "./PickRow";

type Props = { look: PlayerLook; onChange: (look: PlayerLook) => void };

const lengthWords = (length: number): string => {
  if (length <= 0.1) return "Short";
  if (length < 0.45) return "On the neck";
  if (length < 0.8) return "To the collar";
  return "Very long";
};
const tailWords = (length: number): string => {
  if (length < 0.35) return "Short";
  return length < 0.7 ? "Medium" : "Long";
};

/** Some have a beard drawn on their face, whatever the picture shows. */
const isDrawn = ({ beard: { goatee, full, scruff } }: PlayerLook): boolean =>
  Math.max(goatee, full, scruff) > 0.05;

/** Hair and beard: their style, length and color. "Own" is what the picture of the face has. */
export const HairPanel: React.FunctionComponent<Props> = ({ look, onChange }) => {
  const {
    hair,
    beard,
    hairLength = USUAL_HAIR_LENGTH,
    hairColor,
    beardColor,
  } = look.features ?? {};
  const set = (patch: PlayerFeatures) => onChange(withFeatures(look, patch));
  const own = ownHairColor(look.face);
  const beardLikeHair = hairColor ?? own;
  const hasBeard = beard ? beard !== "shaved" : hasOwnBeard(look.face) || isDrawn(look);

  return (
    <>
      <PickRow<HairStyle | "own">
        label="Hair"
        value={hair ?? "own"}
        options={HAIR_CHOICES}
        onChange={(style) => set({ hair: style === "own" ? undefined : style })}
      />
      {canGrow(hair) && (
        <RangeRow
          label="Length"
          value={hairLength}
          min={0}
          max={1}
          step={0.05}
          describe={hair === "ponytail" ? tailWords : lengthWords}
          onChange={(length) => set({ hairLength: length })}
        />
      )}
      <SwatchesRow
        label="Hair color"
        value={hairColor ?? own}
        options={[{ value: own, label: "Own color", color: own }, ...HAIR_COLORS]}
        onChange={(color) => set({ hairColor: color === own ? undefined : color })}
        anyColor
      />
      <PickRow<BeardStyle | "own">
        label="Beard"
        value={beard ?? "own"}
        options={BEARD_CHOICES}
        onChange={(style) => set({ beard: style === "own" ? undefined : style })}
      />
      {hasBeard && (
        <SwatchesRow
          label="Beard color"
          value={beardColor ?? beardLikeHair}
          options={[
            { value: beardLikeHair, label: "Like the hair", color: beardLikeHair },
            ...HAIR_COLORS.filter(({ value }) => value !== beardLikeHair),
          ]}
          onChange={(color) => set({ beardColor: color === beardLikeHair ? undefined : color })}
          anyColor
        />
      )}
      <ControlNote>Hair shows below the cap. It doesn’t change how anybody plays.</ControlNote>
    </>
  );
};
