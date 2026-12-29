import styled, { css, keyframes } from "styled-components";

export const Cover = styled.div`
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  gap: ${({ theme }) => theme.spacing.md};
  text-align: center;
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgVoid};
`;

const pass = keyframes`
  from { background-position: 150% 0; }
  to { background-position: -50% 0; }
`;

/**
 * One file or shader can take seconds, and the bar stands still meanwhile. The light passing over
 * it shows that work goes on.
 */
export const Track = styled.div<{ $still: boolean }>`
  position: relative;
  justify-self: center;

  progress {
    display: block;
  }

  ${({ $still, theme }) =>
    !$still &&
    css`
      &::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(90deg, transparent, ${theme.colors.textPrimary}80, transparent)
          no-repeat;
        background-size: 50% 100%;
        animation: ${pass} 1.6s linear infinite;
      }
    `}
`;
