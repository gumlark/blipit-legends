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
export const FacePicture = styled.span.attrs<{
  $at: string;
  /** Shown instead of the plain face: a picture of the player, or "none" until there is one. */
  $photo?: string;
}>(({ $photo }) => ({
  // Not in a class, because every player has another one.
  style: !$photo
    ? undefined
    : $photo === "none"
      ? { backgroundImage: "none" }
      : {
          backgroundImage: `url(${$photo})`,
          backgroundPosition: "center",
          backgroundSize: "cover",
        },
}))`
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

/** More choices than fit side by side, so they wrap. */
export const Picks = styled.div`
  display: flex;
  flex: 1 1 200px;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.s6};
`;

export const Pick = styled.label`
  position: relative;
  flex: 1 1 auto;
  min-width: ${({ theme }) => theme.sizes.btnLg};

  > input {
    ${covering}
  }

  > span {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: ${({ theme }) => theme.sizes.btnLg};
    padding: 0 ${({ theme }) => theme.spacing.s10};
    color: ${({ theme }) => theme.colors.textLink};
    border: 1px solid ${({ theme }) => theme.colors.borderForm};
    border-radius: ${({ theme }) => theme.radii.lg};
    font-size: ${({ theme }) => theme.fontSizes.md};
  }

  > :checked ~ span {
    color: ${({ theme }) => theme.colors.textPrimary};
    background: ${({ theme }) => theme.colors.borderCard};
    border-color: ${({ theme }) => theme.colors.accentPrimary};
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.colors.accentPrimary};
    font-weight: 600;
  }

  > :focus-visible ~ span {
    ${ring}
  }
`;
