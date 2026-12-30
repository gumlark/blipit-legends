import { PlayBallButton } from "@feat/exhibition/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** One row on phones, where the batter should be near the top. */
export const Head = styled.header`
  h1 {
    margin: 0;
    color: ${({ theme }) => theme.colors.brandCream};
    font-family: ${({ theme }) => theme.fonts.heading};
    text-transform: uppercase;
  }

  ${mq.phone} {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing.md};

    button {
      font-size: ${({ theme }) => theme.fontSizes.h1};
      min-width: 44px;
      min-height: 44px;
      margin: 0;
    }
    button span {
      display: none;
    }
    h1 {
      font-size: ${({ theme }) => theme.fontSizes.h1};
    }
    h1 svg {
      display: none;
    }
  }
`;

/** The pitchers' hand is next to the team, where phones show it without scrolling. */
export const Sides = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 144px;
  align-items: end;
  gap: ${({ theme }) => theme.spacing.md};

  && > div {
    margin: 0;
  }
`;

/** Beside each other on phones, to save height. */
export const Levels = styled.section`
  ${mq.phone} {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
    gap: ${({ theme }) => theme.spacing.md};

    && > div {
      margin: 0;
    }
  }
`;

/** Upright phones have it all in one column, and wider screens have the batter on the left. */
export const Setup = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  grid-template-rows: auto auto auto 1fr;
  gap: ${({ theme }) => theme.spacing.lg};
  margin-block: ${({ theme }) => theme.spacing.md};

  > p {
    margin: 0;
    color: ${({ theme }) => theme.colors.textMuted};
  }

  /* What gets the focus doesn't stop behind the Start button. */
  :is(button, select, input) {
    scroll-margin-bottom: 96px;
  }

  > [data-testid="batter-stage"] {
    grid-area: 1 / 1 / 5 / 2;
    align-self: start;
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
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};
  position: sticky;
  bottom: 0;
  z-index: 1;
  padding-block: ${({ theme }) => theme.spacing.sm}
    calc(${({ theme }) => theme.spacing.sm} + ${({ theme }) => theme.sizes.bottomRoom});
  background: ${({ theme }) => theme.colors.bgGame};
  /* Nothing shows between it and the edge of the screen. */
  box-shadow: 0 ${({ theme }) => theme.spacing.lg} 0 ${({ theme }) => theme.colors.bgGame};

  button {
    min-height: ${({ theme }) => theme.sizes.btnLg};
    margin: 0;
    padding-inline: ${({ theme }) => theme.spacing.lg};
  }
`;

export const StartOver = styled(PlayBallButton)`
  flex: none;
  width: auto;
  white-space: nowrap;
  background: transparent;
  border: 1px solid ${({ theme }) => theme.colors.accentPrimary};
  color: ${({ theme }) => theme.colors.accentPrimary};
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
