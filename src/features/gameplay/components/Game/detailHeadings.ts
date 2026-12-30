import styled, { css } from "styled-components";

/** Titles in the game details panel, including the expandable umpire list. */
export const detailLabel = css`
  font-size: ${({ theme }) => theme.fontSizes.label};
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: ${({ theme }) => theme.letterSpacing.widest};
  color: ${({ theme }) => theme.colors.textSubdued};
  overflow-wrap: anywhere;
`;

export const DetailHeading = styled.h2`
  ${detailLabel}
  margin: 0;
`;

export const SectionHeadingRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.xs};
  margin-bottom: ${({ theme }) => theme.spacing.s6};
  padding-bottom: ${({ theme }) => theme.spacing.xs};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderLog};
`;
