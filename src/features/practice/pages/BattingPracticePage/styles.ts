import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** Upright phones have it all in one column, and wider screens have the batter on the left. */
export const Setup = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  grid-template-rows: auto auto 1fr;
  gap: ${({ theme }) => theme.spacing.lg};
  margin-block: ${({ theme }) => theme.spacing.md};

  > [data-testid="batter-stage"] {
    grid-area: 1 / 1 / 4 / 2;
  }

  ${mq.phone} {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    gap: ${({ theme }) => theme.spacing.md};

    > [data-testid="batter-stage"] {
      grid-area: auto;
    }
  }
`;

/** The button stays at the bottom of the screen for as long as its own place is below that. */
export const InReach = styled.div`
  position: sticky;
  bottom: 0;
  z-index: 1;
  padding-block: ${({ theme }) => theme.spacing.sm}
    calc(${({ theme }) => theme.spacing.sm} + ${({ theme }) => theme.sizes.bottomRoom});
  background: ${({ theme }) => theme.colors.bgGame};
  /* Nothing shows between it and the edge of the screen. */
  box-shadow: 0 ${({ theme }) => theme.spacing.lg} 0 ${({ theme }) => theme.colors.bgGame};

  button {
    margin: 0;
  }
`;

/** Room under the picture, so that the footer shows and a finger has something to scroll by. */
const PEEK = "44px";

/**
 * The picture under the site's header, with the footer below it. It scrolls by itself: swipes on
 * the picture are for the bat. Sideways the picture comes first, and `Shell` scrolls it all.
 */
export const PlayPage = styled.main`
  --stage-height: calc(${({ theme }) => theme.sizes.page} - ${PEEK});
  height: ${({ theme }) => theme.sizes.page};
  overflow: hidden auto;

  > [data-testid="page-footer"] {
    margin: 0;
    padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg}
      calc(${({ theme }) => theme.spacing.sm} + ${({ theme }) => theme.sizes.bottomRoom});
  }

  ${mq.phoneLandscape} {
    --stage-height: calc(100dvh - 28px);
    display: contents;

    > section {
      order: -1;
      flex: none;
    }
  }
`;

export const Waiting = styled.div`
  height: var(--stage-height);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.lg};
  background: ${({ theme }) => theme.colors.bgVoid};
  color: ${({ theme }) => theme.colors.textBody};
  text-align: center;
`;
