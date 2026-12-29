import styled, { css } from "styled-components";

export { type PanelName, TransportBar } from "@gumlark/blipit-tv";

/** Translucent card used by every broadcast graphic. */
export const panelSurface = css`
  background: ${({ theme }) => theme.colors.bgDecisionOverlay};
  border: 1px solid ${({ theme }) => theme.colors.borderPanel};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

/** The booth has the same type and contrast over either picture. */
export const BoothCaption = styled.p<{ $larger?: boolean }>`
  ${panelSurface}
  max-width: 60ch;
  margin: 0;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme, $larger }) =>
    $larger ? theme.fontSizes.dialogTitle : theme.fontSizes.display};
  line-height: 1.35;

  strong {
    margin-right: ${({ theme }) => theme.spacing.s6};
    color: ${({ theme }) => theme.colors.textScoreHeader};
  }
`;

export const focusRing = css`
  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

export const SrOnly = styled.span`
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;

export const IconButton = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: ${({ theme }) => theme.sizes.btnLg};
  height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  background: transparent;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textPrimary};
  font: inherit;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
  }
  &[aria-pressed="true"],
  &[aria-expanded="true"] {
    color: ${({ theme }) => theme.colors.accentBright};
  }
  &:disabled {
    opacity: 0.4;
    cursor: default;
  }
  ${focusRing}
`;

export const TextButton = styled.button`
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0 ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.accentPrimary};
  border: 0;
  border-radius: ${({ theme }) => theme.radii.pill};
  color: ${({ theme }) => theme.colors.btnPrimaryText};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 700;
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  ${focusRing}
`;

export const QuietButton = styled(TextButton)`
  background: ${({ theme }) => theme.colors.bgDecisionButton};
  color: ${({ theme }) => theme.colors.textPrimary};
`;

export const SelectBox = styled.select`
  min-height: ${({ theme }) => theme.sizes.btnLg};
  min-width: 0;
  padding: 0 28px 0 ${({ theme }) => theme.spacing.sm};
  /* Some browsers paint a light box of their own behind the light text, so the arrow is ours. */
  appearance: none;
  color-scheme: dark;
  background:
    linear-gradient(45deg, transparent 50%, currentColor 50%) right 14px center / 6px 6px no-repeat,
    linear-gradient(-45deg, transparent 50%, currentColor 50%) right 9px center / 6px 6px no-repeat,
    ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textPrimary};
  font: inherit;
  /* Below 16px, iOS Safari zooms the page when a select gains focus. */
  font-size: ${({ theme }) => theme.fontSizes.display};
  cursor: pointer;
  ${focusRing}
`;
