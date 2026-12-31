import styled from "styled-components";

import { cq } from "../containerQueries";
import { CornerBar } from "../FreeViewBar/styles";

export const Bar = styled(CornerBar)<{ $hidden: boolean }>`
  flex-wrap: wrap;
  justify-content: flex-end;
  pointer-events: ${({ $hidden }) => ($hidden ? "none" : "auto")};
  /* At once: fading opacity over the 3D picture freezes it (see GraphicCard/styles.ts). */
  opacity: ${({ $hidden }) => ($hidden ? 0 : 1)};

  &:has(:focus-visible) {
    opacity: 1;
  }
  ${cq.narrow} {
    /* Under the score, however many lines it has: a fixed distance from the top covered the names. */
    position: relative;
    top: auto;
    right: auto;
    grid-area: lower;
    align-self: start;
    justify-self: end;
    margin: ${({ theme }) => `${theme.spacing.sm} ${theme.spacing.sm} 0 0`};

    button {
      padding: 0 ${({ theme }) => theme.spacing.md};
    }
  }
`;
