import { theme } from "@shared/theme";
import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

const { colors, spacing, fontSizes, radii, sizes } = theme;

/**
 * Side of the field on phones. It follows the height too, so that on a small one the pause button
 * under the field is still in view, above the stats.
 */
export const MOBILE_FIELD = "min(59vw, max(120px, 45dvh - 145px), 260px)";

export const FieldWrapper = styled.div`
  position: relative;
  overflow: hidden;
  height: 280px;
  width: 100%;
  flex-shrink: 0;

  > svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  ${mq.desktop} {
    --desktop-field: clamp(300px, min(38vw, 52vh), 560px);
    height: calc(var(--desktop-field) * 0.933);
  }

  ${mq.tablet} {
    /*
     * On portrait tablet the field takes the full column width; scale by the
     * narrower of viewport-width and viewport-height so the field is large
     * but doesn't overflow the screen vertically.
     */
    --desktop-field: clamp(300px, min(60vw, 38vh), 520px);
    height: calc(var(--desktop-field) * 0.933);
  }

  ${mq.mobile} {
    flex: 1;
    height: auto;
  }
`;

const button = css`
  min-width: ${sizes.btnLg};
  min-height: ${sizes.btnLg};
  padding: ${spacing.xs} ${spacing.sm};
  background: ${colors.bgInput};
  color: ${colors.textPrimary};
  border: 1px solid ${colors.textSecondaryLink};
  border-radius: ${radii.lg};
  font: inherit;
  font-size: ${fontSizes.md};
  cursor: pointer;
  &:focus-visible {
    outline: 3px solid ${colors.accentBright};
    outline-offset: 2px;
  }
`;

// Use the space outside the third-base line. Leave the plate clear even on a phone.
export const KeyButton = styled.button`
  ${button}
  position: absolute;
  left: ${spacing.s6};
  bottom: ${spacing.s6};
  max-width: 27%;
  &:disabled {
    cursor: default;
  }
  &[aria-expanded="true"] {
    border-color: ${colors.accentBright};
    color: ${colors.accentBright};
  }
`;

const popup = css`
  position: fixed;
  z-index: 1;
  inset: auto 0 max(${spacing.sm}, env(safe-area-inset-bottom));
  margin: 0 auto;
  box-sizing: border-box;
  width: min(330px, 100% - ${spacing.lg});
  max-height: calc(100dvh - ${spacing.lg});
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
  padding: ${spacing.sm} ${spacing.md};
  background: ${colors.bgInput};
  color: ${colors.textPrimary};
  border: 1px solid ${colors.textSecondaryLink};
  border-radius: ${radii.lg};
  text-align: left;
  font-size: ${fontSizes.body};
  line-height: 1.4;
`;

export const Hint = styled.div`
  ${popup}
  width: fit-content;
  max-width: min(330px, 100% - ${spacing.lg});
`;

export const Panel = styled.div`
  ${popup}
  header {
    display: flex;
    position: sticky;
    top: -${spacing.sm};
    align-items: center;
    justify-content: space-between;
    gap: ${spacing.sm};
    background: ${colors.bgInput};
    padding-block: ${spacing.s6};
  }
  button {
    ${button}
  }
  h3 {
    margin: ${spacing.md} 0 ${spacing.xs};
    color: ${colors.accentBright};
    font-size: ${fontSizes.bodyLg};
  }
  p {
    margin: ${spacing.xs} 0;
  }
`;
