import styled from "styled-components";

/** The level itself opens the choice of another. */
export const LevelTool = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.s6};
  min-height: 36px;
  padding: 0 ${({ theme }) => theme.spacing.xs};
  background: none;
  color: inherit;
  border: 0;
  font: inherit;
  cursor: pointer;

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;

/** Narrow enough for the smallest phones, between the way out and the pause button. */
export const Steps = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(56px, 1fr));
  gap: ${({ theme }) => theme.spacing.sm};
  margin-top: ${({ theme }) => theme.spacing.xs};
`;

export const Step = styled.button`
  min-height: 48px;
  background: color-mix(in srgb, ${({ theme }) => theme.colors.bgVoid} 55%, transparent);
  color: ${({ theme }) => theme.colors.textBody};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.card};
  font: 700 ${({ theme }) => theme.fontSizes.h2} ${({ theme }) => theme.fonts.sans};
  cursor: pointer;
  /* Two quick presses would zoom the page. */
  touch-action: manipulation;

  &[aria-disabled="true"] {
    opacity: 0.4;
    cursor: default;
  }

  &:focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
`;
