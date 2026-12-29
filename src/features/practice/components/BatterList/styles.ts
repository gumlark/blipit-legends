import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Group = styled.fieldset`
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;

  /* There the name plate has them all, and nothing scrolls inside the page. */
  ${mq.phone} {
    display: none;
  }
`;

export const Legend = styled.legend`
  padding: 0 0 ${({ theme }) => theme.spacing.s6};
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.label};
  letter-spacing: ${({ theme }) => theme.letterSpacing.wider};
  text-transform: uppercase;
`;

export const Choices = styled.div`
  position: relative;
  display: grid;
  gap: ${({ theme }) => theme.spacing.xs};
  max-height: 300px;
  overflow: auto;
  ${mq.phoneLandscape} {
    max-height: 180px;
  }
  /* Room for the outline of the one that has the focus. */
  margin-inline: -3px;
  padding: 3px;
`;

export const Choice = styled.label`
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0 ${({ theme }) => theme.spacing.md};
  min-height: 44px;
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.bgSurface};
  border: 1px solid ${({ theme }) => theme.colors.borderCard};
  border-radius: ${({ theme }) => theme.radii.lg};
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.base};
  cursor: pointer;

  &[data-chosen="true"] {
    background: ${({ theme }) => theme.colors.bgInput};
    border-color: ${({ theme }) => theme.colors.accentBright};
    box-shadow: inset 0 0 0 1px ${({ theme }) => theme.colors.accentBright};
  }
  &:has(:focus-visible) {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
  }
  input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  strong {
    color: ${({ theme }) => theme.colors.textPrimary};
  }
`;
