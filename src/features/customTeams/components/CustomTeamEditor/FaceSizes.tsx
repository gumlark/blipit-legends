import * as React from "react";

import type { FaceSize, PlayerFeatures, PlayerLook } from "@blipit/league";

import { RangeRow, SwatchesRow } from "./controls";
import { ControlNote } from "./controlStyles";
import { ownHairColor } from "./faceCatalog";
import { EYE_COLORS, HAIR_COLORS, OWN_FACE, withFeatures } from "./featureChoices";
import { PictureButton } from "./playerStyles";
import { SrOnly } from "./workspaceStyles";

type Props = { look: PlayerLook; onChange: (look: PlayerLook) => void };

type Size = { name: FaceSize; label: string; less: string; more: string };
const EYES: readonly Size[] = [
  { name: "eyeSize", label: "Eye size", less: "smaller", more: "larger" },
  { name: "eyeSpacing", label: "Eye spacing", less: "closer", more: "wider" },
];
const BROWS: readonly Size[] = [
  { name: "brows", label: "Eyebrows", less: "thinner", more: "thicker" },
];
const REST: readonly Size[] = [
  { name: "noseWidth", label: "Nose width", less: "narrower", more: "wider" },
  { name: "noseLength", label: "Nose length", less: "shorter", more: "longer" },
  { name: "mouthWidth", label: "Mouth", less: "narrower", more: "wider" },
  { name: "lips", label: "Lips", less: "thinner", more: "fuller" },
  { name: "jaw", label: "Jaw", less: "narrower", more: "wider" },
];

/** "Own" in the middle, and how far from it. */
const wordsFor =
  ({ less, more }: Size) =>
  (value: number): string => {
    if (Math.abs(value) < 0.05) return "Own";
    const word = value < 0 ? less : more;
    if (Math.abs(value) > 0.6) return `Much ${word}`;
    return `${word[0].toUpperCase()}${word.slice(1)}`;
  };

/** Stands for eyes that stay as they are in the picture. */
const OWN_EYES = "#5a5046";

/** Eyes, eyebrows, nose, mouth and jaw, starting from the picture of the face. */
export const FaceSizes: React.FunctionComponent<Props> = ({ look, onChange }) => {
  const features = look.features ?? {};
  const set = (patch: PlayerFeatures) => onChange(withFeatures(look, patch));
  const slider = (size: Size) => (
    <RangeRow
      key={size.name}
      label={size.label}
      value={features[size.name] ?? 0}
      min={-1}
      max={1}
      step={0.1}
      describe={wordsFor(size)}
      onChange={(value) => set({ [size.name]: value })}
    />
  );
  const browsLikeHair = features.hairColor ?? ownHairColor(look.face);
  const isChanged = Object.keys(OWN_FACE).some((name) => name in features);

  return (
    <section>
      <SrOnly as="h3">Eyes, nose and mouth</SrOnly>
      <SwatchesRow
        label="Eye color"
        value={features.eyeColor ?? OWN_EYES}
        options={[{ value: OWN_EYES, label: "Own color", color: OWN_EYES }, ...EYE_COLORS]}
        onChange={(color) => set({ eyeColor: color === OWN_EYES ? undefined : color })}
        anyColor
      />
      {EYES.map(slider)}
      {BROWS.map(slider)}
      <SwatchesRow
        label="Brow color"
        value={features.browColor ?? browsLikeHair}
        options={[
          { value: browsLikeHair, label: "Like the hair", color: browsLikeHair },
          ...HAIR_COLORS.filter(({ value }) => value !== browsLikeHair),
        ]}
        onChange={(color) => set({ browColor: color === browsLikeHair ? undefined : color })}
        anyColor
      />
      {REST.map(slider)}
      {isChanged && (
        <PictureButton type="button" onClick={() => set(OWN_FACE)} data-testid="own-face-button">
          Back to the face’s own
        </PictureButton>
      )}
      <ControlNote>None of this changes how anybody plays.</ControlNote>
    </section>
  );
};
