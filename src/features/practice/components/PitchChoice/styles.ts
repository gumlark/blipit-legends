import styled, { css } from "styled-components";

export const Options = styled.div<{ $isWide: boolean }>`
  display: grid;
  grid-template-columns: 96px;
  grid-auto-rows: 48px;
  gap: ${({ theme }) => theme.spacing.sm};

  /* A row, which goes on below where a narrow screen or the Swing button leaves no room. */
  ${({ $isWide }) =>
    $isWide &&
    css`
      display: flex;
      flex-wrap: wrap;

      > * {
        width: 96px;
        height: 48px;
      }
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
