import styled from "styled-components";

import { cq } from "../containerQueries";
import { panelSurface } from "../shared.styles";

/** As wide as the scorebug above it, which is the room that the Radio field leaves there. */
export const ResultText = styled.p`
  ${panelSurface}
  width: fit-content;
  max-width: 312px;
  box-sizing: border-box;
  margin: ${({ theme }) => theme.spacing.xs} 0 0;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  border-color: ${({ theme }) => theme.colors.accentPrimary};
  border-radius: ${({ theme }) => theme.radii.md};
  font-size: ${({ theme }) => theme.fontSizes.base};
  line-height: 1.35;

  ${cq.narrow} {
    max-width: none;
  }
  ${cq.besideScore} {
    ${cq.phone} {
      max-width: 172px;
    }
  }
`;
