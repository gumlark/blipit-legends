import styled, { css } from "styled-components";

export const Options = styled.div<{ $isWide: boolean }>`
  display: grid;
  gap: ${({ theme }) => theme.spacing.sm};
  ${({ $isWide }) =>
    $isWide
      ? css`
          grid-auto-flow: column;
          grid-auto-columns: 96px;
          grid-template-rows: 48px;
        `
      : css`
          grid-template-columns: 96px;
          grid-auto-rows: 48px;
        `}
`;

/** What it is, small, over what is chosen. */
export const Two = styled.span`
  min-width: 56px;
  text-align: center;

  small {
    display: block;
    color: ${({ theme }) => theme.colors.textMuted};
    font-weight: 500;
  }
`;
