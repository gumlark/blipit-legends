import { covering, ring, Tick } from "@gumlark/blipit-components/game/TeamEditor/controlStyles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

import { FACE_COLUMNS, FACE_ROWS, FACES_PICTURE } from "./faceCatalog";

export {
  ControlLabel,
  ControlNote,
  ControlRow,
  ControlValue,
  Slider,
  StepperButton,
  Tick,
  Toggle,
  ToggleTrack,
} from "@gumlark/blipit-components/game/TeamEditor/controlStyles";

/** Sized by whatever it is put in. */
export const FacePicture = styled.span<{ $at: string }>`
  display: block;
  background: ${({ theme }) => theme.colors.bgInput} url(${FACES_PICTURE});
  background-position: ${({ $at }) => $at};
  background-size: ${FACE_COLUMNS * 100}% ${FACE_ROWS * 100}%;
  border-radius: ${({ theme }) => theme.radii.md};
`;

/** All of them at once, without scrolling. */
export const FaceGrid = styled.fieldset`
  display: grid;
  grid-template-columns: repeat(${FACE_COLUMNS}, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing.sm};
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
`;

export const FaceOption = styled.label`
  position: relative;
  display: block;
  height: ${({ theme }) => theme.sizes.btnLg};

  > input {
    ${covering}
  }

  > ${FacePicture} {
    height: 100%;
  }

  > :checked ~ ${FacePicture} {
    outline: 3px solid ${({ theme }) => theme.colors.textPrimary};
    outline-offset: -1px;
  }

  > :checked ~ ${Tick} {
    display: grid;
  }

  > :focus-visible ~ ${FacePicture} {
    ${ring}
  }

  ${mq.desktop} {
    height: 64px;
  }
`;

/** The number of the teammate who has the face already. */
export const WornBy = styled.span`
  position: absolute;
  top: 0;
  right: 0;
  padding: 0 ${({ theme }) => theme.spacing.s3};
  color: ${({ theme }) => theme.colors.brandCream};
  background: ${({ theme }) => theme.colors.bgGame};
  border-radius: 0 ${({ theme }) => theme.radii.md} 0 ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.xs};
  font-weight: 600;
  line-height: 15px;
  pointer-events: none;
`;
