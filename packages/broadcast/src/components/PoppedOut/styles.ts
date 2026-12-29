import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Cover = styled.div<{ $quiet: boolean }>`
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

  /* On a phone a decision lies over it, and lets words through. */
  ${mq.mobile} {
    > * {
      visibility: ${({ $quiet }) => ($quiet ? "hidden" : "inherit")};
    }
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
    /* Not "visible": that would show it through whatever hides the field, such as a decision. */
    visibility: ${({ $away }) => ($away ? "hidden" : "inherit")};
  }
`;
