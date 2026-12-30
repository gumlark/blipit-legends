import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

import { SectionHeadingRow } from "../Game/detailHeadings";

export const HeadingRow = styled(SectionHeadingRow)`
  margin-top: ${({ theme }) => theme.spacing.md};
`;

export const Toggle = styled.button`
  min-height: 44px;
  max-width: 100%;
  overflow-wrap: anywhere;
  background: none;
  border: 1px solid currentColor;
  border-radius: ${({ theme }) => theme.radii.sm};
  color: ${({ theme }) => theme.colors.textSecondaryLink};
  font-size: ${({ theme }) => theme.fontSizes.label};
  cursor: pointer;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: 2px;
  }
`;

export const Area = styled.div`
  /* Keeps the hidden words of its lines inside, or they would lengthen the page. */
  position: relative;
  overflow-y: auto;
  padding-right: ${({ theme }) => theme.spacing.sm};
  max-height: 300px;
  min-height: 60px;
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: -2px;
  }
  ${mq.mobile} {
    min-height: auto;
  }
`;

export const Line = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.s6};
  align-items: baseline;
  font-size: ${({ theme }) => theme.fontSizes.label};
  padding: ${({ theme }) => theme.spacing.s3} ${({ theme }) => theme.spacing.s5};
  color: ${({ theme }) => theme.colors.textLight};
  ${mq.notMobile} {
    font-size: ${({ theme }) => theme.fontSizes.base};
  }
`;

export const Tag = styled.span<{ $big: boolean }>`
  flex: none;
  min-width: 28px;
  font-weight: bold;
  color: ${({ $big, theme }) => ($big ? theme.colors.accentPrimary : theme.colors.textScoreHeader)};
`;

export const Runs = styled.span`
  flex: none;
  color: ${({ theme }) => theme.colors.textDanger};
  font-size: ${({ theme }) => theme.fontSizes.sm};
`;

export const EmptyState = styled.div`
  color: ${({ theme }) => theme.colors.textLight};
  font-size: ${({ theme }) => theme.fontSizes.label};
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.s5};
`;

export const Log = styled.div`
  font-size: ${({ theme }) => theme.fontSizes.label};
  padding: ${({ theme }) => theme.spacing.s3} ${({ theme }) => theme.spacing.s5};
  color: ${({ theme }) => theme.colors.textLight};
  ${mq.notMobile} {
    font-size: ${({ theme }) => theme.fontSizes.base};
  }
  ${mq.mobile} {
    font-size: ${({ theme }) => theme.fontSizes.sm};
  }
`;

export const GameSeed = styled.div`
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textMuted};
  font-size: ${({ theme }) => theme.fontSizes.label};
  padding: ${({ theme }) => theme.spacing.s6} ${({ theme }) => theme.spacing.s5};
`;
