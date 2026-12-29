import styled from "styled-components";

export const Cover = styled.div`
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.md};
  text-align: center;
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgVoid};
  pointer-events: auto;

  p {
    margin: 0;
  }
`;

/** Keeps the place of what it holds, so nothing around it moves. */
export const Held = styled.div<{ $away: boolean }>`
  position: relative;
  min-width: 0;
  min-height: 0;
  height: 100%;

  > :first-child {
    height: 100%;
    visibility: ${({ $away }) => ($away ? "hidden" : "visible")};
  }
`;
