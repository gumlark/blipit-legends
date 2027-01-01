import styled from "styled-components";

import { cq } from "../containerQueries";

/** Top right, clear of the scorebug; on narrow stages one row further down. */
export const CornerBar = styled.div`
  position: absolute;
  top: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-top));
  right: max(${({ theme }) => theme.spacing.md}, env(safe-area-inset-right));
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};

  ${cq.narrow} {
    top: calc(max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-top)) + 54px);
    right: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right));
  }
`;

/** Two wide buttons would cover the scorebug there, so they get a row above the controls. */
export const Bar = styled(CornerBar)`
  ${cq.narrow} {
    position: static;
    /* No wider than its buttons, so the picture beside them can still be dragged. */
    order: -1;
    flex-wrap: wrap;
  }
`;

/** Said once, under the buttons, or over them on a narrow stage. */
export const Hint = styled.p`
  position: absolute;
  top: 100%;
  right: 0;
  width: max-content;
  max-width: min(32ch, 80vw);
  margin: ${({ theme }) => theme.spacing.sm} 0 0;
  padding: ${({ theme }) => `${theme.spacing.sm} ${theme.spacing.md}`};
  border-radius: 6px;
  background: rgb(0 0 0 / 70%);
  color: #fff;
  font-size: 0.85rem;
  pointer-events: none;

  ${cq.narrow} {
    position: static;
    margin: 0 0 ${({ theme }) => theme.spacing.sm};
    order: -1;
    width: 100%;
  }
`;
