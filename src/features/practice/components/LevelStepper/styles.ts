import styled from "styled-components";

export const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.sm};
`;

/** As wide as the other buttons at the edge, however long it is pressed. */
export const Cell = styled.button<{ $isOpen?: boolean }>`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 48px;
  min-height: 48px;
  padding: 0;
  background: ${({ theme }) => theme.colors.overlayDark};
  color: ${({ theme, $isOpen }) => ($isOpen ? theme.colors.accentBright : theme.colors.textBody)};
  border: 1px solid
    ${({ theme, $isOpen }) => ($isOpen ? theme.colors.accentPrimary : theme.colors.borderForm)};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 700 ${({ theme }) => theme.fontSizes.h2} / 1 ${({ theme }) => theme.fonts.heading};
  cursor: pointer;
  /* Two quick presses would zoom the page. */
  touch-action: manipulation;

  small {
    color: ${({ theme }) => theme.colors.textMuted};
    font: 500 ${({ theme }) => theme.fontSizes.sm} / 1.2 ${({ theme }) => theme.fonts.sans};
  }

  &[aria-disabled="true"] {
    opacity: 0.4;
    cursor: default;
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;
