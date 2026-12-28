import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Picker = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.xs};
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
`;

export const FieldToggle = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  min-height: max(44px, ${({ theme }) => theme.sizes.btnLg});
  padding-inline: ${({ theme }) => theme.spacing.xs};
  cursor: pointer;
  font-size: ${({ theme }) => theme.fontSizes.md};
  input {
    width: 1.125rem;
    height: 1.125rem;
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: inherit;
  }
  &:has(input:focus-visible) {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

export const Switch = styled.fieldset`
  display: inline-flex;
  flex-wrap: wrap;
  min-width: 0;
  max-width: 100%;
  margin: 0;
  padding: ${({ theme }) => theme.spacing.xxs};
  background: ${({ theme }) => theme.colors.bgInputSm};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.pill};
`;

export const Choice = styled.label`
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: max(44px, ${({ theme }) => theme.sizes.btnLg});
  min-width: 44px;
  justify-content: center;
  padding: 0 ${({ theme }) => theme.spacing.lg};
  border-radius: ${({ theme }) => theme.radii.pill};
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: 600;
  cursor: pointer;

  ${mq.mobile} {
    padding: 0 ${({ theme }) => theme.spacing.md};
  }

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: inherit;
  }
  &:has(input:checked) {
    text-decoration: underline;
    text-underline-offset: 0.18em;
    background: ${({ theme }) => theme.colors.accentPrimary};
    color: ${({ theme }) => theme.colors.btnPrimaryText};
  }
  &:has(input:focus-visible) {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
  &:has(input:disabled) {
    opacity: 0.5;
    cursor: default;
  }
`;

/** On phones the word is only for screen readers, so the page controls fit on one line. */
export const LongLabel = styled.span`
  color: inherit;
  ${mq.mobile} {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
`;

export const Reason = styled.p`
  flex-basis: 100%;
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.base};
  &:empty {
    position: absolute;
    margin: 0;
  }
`;

export const Cancel = styled.button`
  font: inherit;
  min-height: 44px;
  padding-inline: ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgInputSm};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  cursor: pointer;
  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;
