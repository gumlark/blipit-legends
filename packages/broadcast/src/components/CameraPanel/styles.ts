import styled, { css } from "styled-components";

import { focusRing } from "../shared.styles";

export const Ways = styled.div`
  display: flex;
  gap: 2px;
  margin: ${({ theme }) => theme.spacing.sm} 0;
  padding: 2px;
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.pill};
`;

const choice = css`
  min-height: ${({ theme }) => theme.sizes.btnLg};
  color: ${({ theme }) => theme.colors.textPrimary};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  cursor: pointer;
  ${focusRing}
`;

export const Way = styled.button`
  ${choice}
  flex: 1 1 auto;
  padding: 0 ${({ theme }) => theme.spacing.s6};
  background: transparent;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.pill};
  font-weight: 700;

  &:hover {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
  }
  &[aria-pressed="true"] {
    background: ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.btnPrimaryText};
  }
`;

export const Cameras = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: ${({ theme }) => theme.spacing.s6};
`;

export const Camera = styled.button`
  ${choice}
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  text-align: left;

  &:hover {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
  }
  /* The thicker line says it without the color. */
  &[aria-pressed="true"] {
    border-color: ${({ theme }) => theme.colors.accentPrimary};
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.accentBright};
    font-weight: 700;
  }
`;
