import styled from "styled-components";

export const Flight = styled.g`
  color: ${({ theme }) => theme.colors.bgVoid};
  pointer-events: none;
`;

export const Baseball = styled.circle`
  fill: ${({ theme }) => theme.colors.baseAway};
  stroke: ${({ theme }) => theme.colors.baseAway};
`;
