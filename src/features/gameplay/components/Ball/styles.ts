import { theme } from "@shared/theme";
import styled from "styled-components";

export const Flight = styled.g`
  color: ${theme.colors.bgVoid};
  pointer-events: visiblePainted;
`;

export const Baseball = styled.circle`
  fill: ${theme.colors.baseAway};
  stroke: ${theme.colors.baseAway};
`;
