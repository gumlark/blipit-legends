import styled, { css } from "styled-components";

import { focusRing, panelSurface } from "../shared.styles";

/** The card that settings and other lists stand in, over a picture that goes on behind it. */
export const PanelFrame = styled.section`
  ${panelSurface}
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.radii.xl};
`;

/** The same card along the bottom of an upright phone, with the picture above it. */
export const bottomSheet = css`
  inset: auto 0 0;
  box-sizing: border-box;
  width: 100%;
  max-width: none;
  margin: 0;
  padding-bottom: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-bottom));
  border-width: 1px 0 0;
  border-radius: ${({ theme }) => theme.radii.xl} ${({ theme }) => theme.radii.xl} 0 0;
  text-align: left;
`;

/** In the settings it stays in sight, and the way out and the way back with it. */
export const PanelHeader = styled.header<{ $stays: boolean }>`
  position: ${({ $stays }) => ($stays ? "sticky" : "static")};
  z-index: 1;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: ${({ theme }) => theme.colors.bgSurface};
  margin: 0 -${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.xs} 0
    ${({ theme }) => theme.spacing.md};

  /* The arrow is drawn in the middle of its button, so this lines it up with the rows. */
  [data-back] {
    margin-left: -${({ theme }) => theme.spacing.md};
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: ${({ theme }) => theme.fontSizes.dialogTitle};
  }
`;

export const Note = styled.p`
  margin: ${({ theme }) => theme.spacing.sm} 0;
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.base};
  line-height: 1.4;
`;

export const Pages = styled.ul`
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  padding: 0;
  list-style: none;

  li {
    padding: ${({ theme }) => theme.spacing.xs} 0;
    border-top: 1px solid ${({ theme }) => theme.colors.borderPanel};
  }
`;

/** Leads to a second page, and says what is chosen there. */
export const PageRow = styled.button`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  width: 100%;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  padding: ${({ theme }) => theme.spacing.xs} 0;
  background: transparent;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textPrimary};
  font: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  text-align: left;
  cursor: pointer;

  strong {
    flex: 1 1 auto;
  }
  span {
    color: ${({ theme }) => theme.colors.textMuted};
    text-align: right;
  }
  &::after {
    content: "";
    flex: none;
    width: 7px;
    height: 7px;
    margin: 0 ${({ theme }) => theme.spacing.xs};
    border: solid ${({ theme }) => theme.colors.textScoreHeader};
    border-width: 2px 2px 0 0;
    rotate: 45deg;
  }
  &:hover {
    background: ${({ theme }) => theme.colors.helpButtonBgHover};
  }
  ${focusRing}
`;

export const Field = styled.label`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr);
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-height: ${({ theme }) => theme.sizes.btnXl};
  font-size: ${({ theme }) => theme.fontSizes.md};
`;

export const Check = styled.label`
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: ${({ theme }) => theme.sizes.btnLg};
  font-size: ${({ theme }) => theme.fontSizes.md};
  cursor: pointer;

  input {
    width: 22px;
    height: 22px;
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
  }
`;

export const Channel = styled.div`
  display: grid;
  grid-template-columns: 7.5em minmax(0, 1fr) auto;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  font-size: ${({ theme }) => theme.fontSizes.md};

  input {
    width: 100%;
    height: ${({ theme }) => theme.sizes.btnLg};
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
  }
`;

export const Keys = styled.dl`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.lg};
  margin: 0 0 ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.base};

  div {
    display: flex;
    gap: ${({ theme }) => theme.spacing.s6};
  }
  dt {
    color: ${({ theme }) => theme.colors.textPrimary};
    font-weight: 700;
  }
  dd {
    margin: 0;
  }
`;

export const Segments = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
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

export const Segment = styled.button`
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

export const Choices = styled.div<{ $isList: boolean }>`
  display: grid;
  grid-template-columns: ${({ $isList }) => ($isList ? "1fr" : "repeat(2, minmax(0, 1fr))")};
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const ChoiceButton = styled.button`
  ${choice}
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.bgInput};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.lg};
  text-align: left;

  /* What comes of it, at the other end. */
  &:has(span) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${({ theme }) => theme.spacing.md};
  }
  span {
    color: ${({ theme }) => theme.colors.textMuted};
    font-weight: 400;
    text-align: right;
  }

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
