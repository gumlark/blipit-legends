import styled from "styled-components";

export * from "@gumlark/blipit-components/game/UpdateBanner/styles";

/** Around the notice, whose buttons step back while an update is on its way. */
export const Pressed = styled.div`
  &[aria-busy="true"] button {
    opacity: 0.5;
    pointer-events: none;
  }
`;
