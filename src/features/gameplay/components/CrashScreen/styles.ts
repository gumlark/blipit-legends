import {
  ActionButton,
  Title as PageTitle,
} from "@feat/gameplay/components/DataUpgradeFailed/styles";
import styled from "styled-components";

export {
  ActionButton,
  Actions,
  Details,
  Text,
} from "@feat/gameplay/components/DataUpgradeFailed/styles";

export const Main = styled.main`
  max-width: 680px;
  margin: 0 auto;
`;

/** Only takes the focus so that it is read out, so it shows no ring. */
export const Title = styled(PageTitle)`
  &:focus {
    outline: none;
  }
`;

export const Heading = styled.h2`
  margin: 0 0 ${({ theme }) => theme.spacing.sm};
  color: ${({ theme }) => theme.colors.textPrimary};
  font-size: ${({ theme }) => theme.fontSizes.lg};
`;

export const Section = styled.section`
  margin-bottom: ${({ theme }) => theme.spacing.xl};
`;

/** Always there, because screen readers only read what changes in it. */
export const Result = styled.p`
  margin: ${({ theme }) => theme.spacing.sm} 0;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.md};

  &:empty {
    margin: 0;
  }
`;

export const Summary = styled.summary`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: ${({ theme }) => theme.colors.textLink};
  font-size: ${({ theme }) => theme.fontSizes.md};
  text-decoration: underline;
  cursor: pointer;
`;

export const Report = styled.pre`
  max-height: 50dvh;
  margin: 0;
  padding: ${({ theme }) => theme.spacing.md};
  overflow: auto;
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.md};
  color: ${({ theme }) => theme.colors.textBody};
  font: ${({ theme }) => theme.fontSizes.sm} monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
`;

export const LastButton = styled(ActionButton)`
  margin-top: ${({ theme }) => theme.spacing.xl};
`;
