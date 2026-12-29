import { HomeContainer as BaseContainer } from "@gumlark/blipit-components/game/Home/styles";
import { Shortcuts as TwoByTwo } from "@shared/components/TitleScreen/styles";
import { mq } from "@shared/utils/mediaQueries";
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

/** Has no gap for any number of shortcuts: a last one alone gets the whole row. */
export const Shortcuts = styled(TwoByTwo)`
  > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }

  ${mq.desktop} {
    grid-template-columns: none;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;

    > :last-child:nth-child(odd) {
      grid-column: auto;
    }
  }
`;
