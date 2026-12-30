import styled from "styled-components";

export const Trail = styled.svg`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;

  polyline {
    fill: none;
    stroke: ${({ theme }) => theme.colors.brandCream};
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  polyline[data-edge] {
    stroke: ${({ theme }) => theme.colors.bgVoid};
    stroke-width: 7;
  }
`;
