import styled from "styled-components";

import { cq } from "../containerQueries";

/** The three ways stay in sight below the title while what belongs to one of them scrolls. */
export const Ways = styled.div`
  /* The margins of the row of buttons belong to the background. */
  display: flow-root;
  position: sticky;
  z-index: 1;
  top: calc(${({ theme }) => theme.sizes.btnLg} + ${({ theme }) => theme.spacing.xs});
  margin: 0 -${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.sm};
  padding: 0 ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.bgSurface};
  /* What is below looks the same, so a line says that it belongs to the one chosen here. */
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderForm};

  /* Hardly anything would be left below them. */
  ${cq.squat} {
    position: static;
  }
`;
