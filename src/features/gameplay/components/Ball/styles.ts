import { BoothCaption } from "@blipit/broadcast/components/shared.styles";
import { theme } from "@shared/theme";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Flight = styled.g`
  color: ${theme.colors.bgVoid};
  pointer-events: visiblePainted;
`;

export const Baseball = styled.circle`
  fill: ${theme.colors.baseAway};
  stroke: ${theme.colors.baseAway};
`;

// Screen-space text must never rescale the SVG, intercept taps or cover the plate.
export const FieldCaption = styled(BoothCaption)`
  position: absolute;
  inset: 0 0 auto;
  pointer-events: none;
  z-index: 1;
  margin-inline: auto;
  width: fit-content;
  box-sizing: border-box;
  max-width: min(60ch, 100%);
  overflow-wrap: anywhere;
  text-wrap: pretty;
  ${mq.mobile} {
    /* Sit over the weather strip at the top edge of the picture. */
    inset: auto 0 calc(100% - ${theme.spacing.xs});
    font-size: ${theme.fontSizes.base};
    padding: ${theme.spacing.xs} ${theme.spacing.sm};
    line-height: 1.25;
  }
`;
