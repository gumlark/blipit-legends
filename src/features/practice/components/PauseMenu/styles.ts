import { bottomSheet, PanelFrame } from "@blipit/broadcast/components/panel/styles";
import { QuietButton, TextButton } from "@blipit/broadcast/components/shared.styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** At the side of the picture, or along the bottom of an upright phone. */
export const Sheet = styled(PanelFrame)`
  position: absolute;
  inset: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.md} auto auto;
  width: 380px;
  max-height: calc(100% - 2 * ${({ theme }) => theme.spacing.md});
  font: ${({ theme }) => theme.fontSizes.md} ${({ theme }) => theme.fonts.sans};
  touch-action: pan-y;

  ${mq.phone} {
    ${bottomSheet}
    max-height: 75%;
  }

  /* A slider moves sideways under the finger. */
  input[type="range"] {
    touch-action: pan-y;
  }
`;

export const GoOn = styled(TextButton)`
  width: 100%;
  margin: ${({ theme }) => theme.spacing.xs} 0 ${({ theme }) => theme.spacing.sm};
`;

export const Leave = styled(QuietButton)`
  width: 100%;
  margin-top: ${({ theme }) => theme.spacing.sm};
`;
