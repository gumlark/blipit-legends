import { HomeContainer as BaseContainer } from "@gumlark/blipit-components/game/Home/styles";
import styled from "styled-components";

export * from "@gumlark/blipit-components/game/Home/styles";

/** A column, so that the footer goes to the bottom of a window with room to spare. */
export const HomeContainer = styled(BaseContainer)`
  display: flex;
  flex-direction: column;
  min-height: ${({ theme }) => theme.sizes.page};

  > * {
    flex: none;
    min-width: 0;
  }
  > footer {
    margin-top: auto;
  }
`;
