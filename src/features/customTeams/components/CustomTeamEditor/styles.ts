import {
  CancelBtn as SharedCancelBtn,
  NextBtn as SharedNextBtn,
  SaveBtn as SharedSaveBtn,
  SquareBtn as SharedSquareBtn,
} from "@gumlark/blipit-components/game/TeamEditor/styles";
import styled, { css } from "styled-components";

export * from "@gumlark/blipit-components/game/TeamEditor/styles";

/** The shared editor's buttons are fully round. Here they get the corners of this app's others. */
const corners = css`
  border-radius: ${({ theme }) => theme.radii.lg};
`;

export const SaveBtn = styled(SharedSaveBtn)`
  ${corners}
`;

export const CancelBtn = styled(SharedCancelBtn)`
  ${corners}
`;

export const NextBtn = styled(SharedNextBtn)`
  ${corners}
`;

export const SquareBtn = styled(SharedSquareBtn)`
  ${corners}
`;
