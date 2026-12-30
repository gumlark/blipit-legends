import { FixedBottomBanner } from "@shared/components/FixedBottomBanner/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Question = styled(FixedBottomBanner)`
  z-index: 9000;
  text-align: left;
  max-height: 70dvh;
  overflow-y: auto;

  /* On a phone held sideways, answers below the words would start out of sight. */
  ${mq.phoneLandscape} {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) auto;
    align-items: start;
    column-gap: ${({ theme }) => theme.spacing.lg};
  }
`;

/** Beside the title, whose line it shares. */
export const CloseButton = styled.button`
  float: right;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -${({ theme }) => theme.spacing.sm} -${({ theme }) => theme.spacing.sm} 0 0;
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.textBody};
  cursor: pointer;

  ${mq.phoneLandscape} {
    order: 1;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: -2px;
  }
`;

export const Words = styled.div`
  max-width: 82ch;
  margin: 0 auto;
  overflow-wrap: anywhere;
  line-height: 1.4;

  h2 {
    margin: 0 0 ${({ theme }) => theme.spacing.xs};
    font-size: ${({ theme }) => theme.fontSizes.lg};
    color: ${({ theme }) => theme.colors.textPrimary};
    outline: none;
  }

  p {
    margin: 0 0 ${({ theme }) => theme.spacing.sm};
  }
`;

export const Answers = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  max-width: 82ch;
  margin: 0 auto;
`;

export const Links = styled.div`
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  gap: 0 ${({ theme }) => theme.spacing.xl};

  ${mq.mobile} {
    flex-basis: 100%;
  }

  a,
  button {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0;
    background: none;
    border: none;
    color: ${({ theme }) => theme.colors.textLink};
    font: inherit;
    text-align: left;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;

    &:focus-visible {
      outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
      outline-offset: 2px;
    }
  }
`;

/** Both answers look the same, so that neither is pushed. */
export const Answer = styled.button`
  flex: 0 1 9em;
  min-width: 0;
  overflow-wrap: anywhere;
  min-height: max(44px, ${({ theme }) => theme.sizes.btnXl});
  padding: ${({ theme }) => theme.spacing.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.textLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.body};
  font-family: inherit;
  font-weight: 600;
  cursor: pointer;

  ${mq.mobile} {
    /* An answer moves to the next row as text grows. */
    flex: 1 1 6em;
  }
  ${mq.phoneLandscape} {
    flex: 1 1 6em;
  }

  &:hover {
    border-color: ${({ theme }) => theme.colors.textSecondaryLink};
    color: ${({ theme }) => theme.colors.textBody};
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const ChangeButton = styled.button`
  min-height: ${({ theme }) => theme.sizes.btnXl};
  padding: 0 ${({ theme }) => theme.spacing.md};
  background: none;
  border: none;
  color: ${({ theme }) => theme.colors.textLink};
  font-size: ${({ theme }) => theme.fontSizes.sub};
  font-family: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;
