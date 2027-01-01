import { focusRing } from "@shared/utils/focusRing";
import styled from "styled-components";

export const AtTheEnd = styled.div`
  /* Keeps the hidden words inside whatever scrolls. Outside it, they would make the page longer. */
  position: relative;
  flex: none;
  margin-top: auto;
  padding-top: ${({ theme }) => theme.spacing.lg};

  :is(a, button) {
    ${focusRing}
  }

  a > span {
    color: inherit;
  }
`;

export const SrOnly = styled.span`
  position: absolute;
  /* Or it sticks out one pixel beside a link at the edge of the page. */
  margin: -1px;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
`;
