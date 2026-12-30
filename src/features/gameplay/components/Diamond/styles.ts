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

  /* The shared stage reserves separate space for score, captions and controls. */
  &[data-embedded] {
    container: radio-field / size;
    height: 100%;
    min-height: 0;
    min-width: 0;
    display: grid;
    /* The key and a player's details share one rail. Opening the details
       must not change the SVG transform used for both drawing and taps. */
    grid-template: minmax(0, 1fr) / minmax(0, 1fr) clamp(116px, 34%, 260px);
    column-gap: ${spacing.xs};
    > svg {
      position: static;
      grid-area: 1 / 1;
      min-width: 0;
      min-height: 0;
    }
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
  [data-embedded] & {
    position: static;
    grid-area: 1 / 2;
    place-self: center;
    max-width: 100%;
  }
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
  [data-embedded] & {
    position: absolute;
    inset: auto 0 0 auto;
    max-width: min(330px, 65%);
    max-height: 42%;
    padding: ${spacing.xs} ${spacing.sm};
    font-size: ${fontSizes.base};
    &[data-above] {
      top: 0;
      bottom: auto;
    }
  }
`;

export const Panel = styled.div<{ $compact: boolean }>`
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
  header button,
  select + button {
    ${button}
  }
  select + button {
    margin-top: ${spacing.xs};
  }
  select {
    ${button}
    max-width: 100%;
    width: 100%;
    font-size: ${fontSizes.display};
  }
  h3 {
    margin: ${spacing.md} 0 ${spacing.xs};
    color: ${colors.accentBright};
    font-size: ${fontSizes.bodyLg};
  }
  > div:last-child p {
    margin: ${spacing.xs} 0;
  }
  [data-embedded] & {
    position: absolute;
    inset: 0;
    margin: auto;
    width: min(340px, 100%);
    max-height: 100%;
    height: fit-content;
    scroll-padding-block: ${sizes.btnXxl} ${spacing.sm};
    header button {
      flex-shrink: 0;
    }
    &[data-selection] {
      position: static;
      grid-area: 1 / 2;
      min-width: 0;
      width: 100%;
      padding: ${spacing.s6};
      font-size: ${fontSizes.base};
      line-height: 1.3;
      scroll-padding-top: ${spacing.s6};
      header {
        position: static;
        gap: ${spacing.xs};
        padding: 0;
      }
      header button {
        font-size: ${fontSizes.dialogTitle};
      }
    }
  }
  ${({ $compact }) =>
    $compact &&
    css`
      &:popover-open {
        display: grid;
      }
      @supports not selector(:popover-open) {
        display: grid;
      }
      grid-template-columns: min(172px, 57%) minmax(0, 1fr);
      min-height: min(118px, 20dvh);
      align-items: center;
      gap: ${spacing.s6};
      width: min(440px, 100% - ${spacing.lg});
      padding: ${spacing.xs};
      font-size: ${fontSizes.base};
      line-height: 1.25;
      header {
        position: static;
        padding: 0;
        gap: ${spacing.xs};
      }
      header button {
        font-size: ${fontSizes.dialogTitle};
      }
      @media (max-width: 360px) {
        header {
          display: contents;
        }
        header strong {
          display: block;
        }
        header button {
          float: right;
          margin: ${spacing.s6} 0 0 ${spacing.sm};
        }
        > div:last-child p {
          font-size: ${fontSizes.sm};
        }
      }
      small {
        color: ${colors.textScoreHeader};
      }
    `}
`;
