import { FixedBottomBanner } from "@shared/components/FixedBottomBanner/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Question = styled(FixedBottomBanner)`
  z-index: 9000;
  display: flex;
  align-items: flex-start;
  align-items: safe center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.xxl};
  text-align: left;
  max-height: 60dvh;
  overflow-y: auto;

  ${mq.mobile} {
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    gap: ${({ theme }) => theme.spacing.md};
  }

  ${mq.phoneLandscape} {
    flex-direction: row;
    align-items: flex-start;
    align-items: safe center;
  }
`;

export const Words = styled.div`
  max-width: 62ch;
  overflow-wrap: anywhere;
  line-height: 1.4;

  h2 {
    margin: 0 0 ${({ theme }) => theme.spacing.xs};
    font-size: ${({ theme }) => theme.fontSizes.body};
    color: ${({ theme }) => theme.colors.textPrimary};
    outline: none;
  }

  p {
    margin: 0;
  }

  a {
    color: ${({ theme }) => theme.colors.textLink};
  }
`;

export const Answers = styled.div`
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 0;
  ${mq.mobile} {
    flex-flow: row wrap;
  }
  ${mq.phoneLandscape} {
    flex-flow: column nowrap;
    max-width: 50%;
  }
`;

/** All answers look the same, so that neither is pushed. */
export const Answer = styled.button`
  flex: 1 0 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  min-height: ${({ theme }) => theme.sizes.btnXl};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.textLink};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.body};
  font-family: inherit;
  font-weight: 600;
  cursor: pointer;

  ${mq.mobile} {
    /* Let whole choices move to the next row as text grows. */
    flex: 1 1 6em;
  }
  ${mq.phoneLandscape} {
    flex: 1 0 auto;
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
