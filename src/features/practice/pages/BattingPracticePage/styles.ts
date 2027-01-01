import { PlayBallButton } from "@feat/exhibition/styles";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import { stageTitle } from "@shared/components/PlayerStage/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** When the controls reflow after rotation or a text-size change, anchoring a
 * field can pull the player arrows up behind the header. Keep the scroll offset. */
export const SetupPage = styled(PageContainer)`
  overflow-anchor: none;
`;

/** One row with the way back, the same as above a player in the team editor. */
export const Head = styled.header`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.xs};
  min-height: ${({ theme }) => theme.sizes.btnXl};

  h1 {
    margin: 0;
    ${stageTitle}
  }
`;

export const Back = styled.button`
  display: grid;
  flex: none;
  place-items: center;
  width: ${({ theme }) => theme.sizes.btnLg};
  height: ${({ theme }) => theme.sizes.btnLg};
  padding: 0;
  color: ${({ theme }) => theme.colors.textLink};
  background: none;
  border: 0;
  border-radius: ${({ theme }) => theme.radii.lg};
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.accentPrimary};
    outline-offset: -2px;
  }
`;

/** A desktop has everybody, the picture and the settings side by side. A phone has one column. */
export const Setup = styled.div`
  --stage: clamp(400px, 100dvh - 240px, 640px);
  display: grid;
  grid-template-columns: 290px minmax(0, 6fr) minmax(0, 5fr);
  gap: ${({ theme }) => theme.spacing.xl};
  align-items: start;
  margin-block: ${({ theme }) => theme.spacing.sm};

  > [data-testid="batter-stage"] {
    grid-area: 1 / 2;
    height: var(--stage);
  }
  > [data-testid="player-side"] {
    grid-area: 1 / 1;
    max-height: var(--stage);
  }

  /* What gets the focus doesn't stop behind the Start button. */
  :is(button, select, input) {
    scroll-margin-bottom: 96px;
  }

  ${mq.twoColumns} {
    --stage: clamp(230px, 100dvh - 150px, 560px);
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: ${({ theme }) => theme.spacing.lg};

    > [data-testid="batter-stage"] {
      grid-area: 1 / 1;
    }
  }
  ${mq.phone} {
    --stage: clamp(300px, 100dvh - 410px, 520px);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: ${({ theme }) => theme.spacing.sm};

    > [data-testid="batter-stage"] {
      flex: none;
    }
  }
`;

/** On a phone its parts are the page's own, or the button at the bottom couldn't stay in view. */
export const Settings = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing.lg};
  min-width: 0;

  > p {
    margin: 0;
    color: ${({ theme }) => theme.colors.textMuted};
  }

  ${mq.phone} {
    display: contents;
  }
`;

/** What makes a difference at the plate. */
export const Ratings = styled.ul`
  display: flex;
  flex-wrap: wrap;
  gap: 0 ${({ theme }) => theme.spacing.xl};
  margin: 0;
  padding: 0;
  list-style: none;
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.md};

  strong {
    color: ${({ theme }) => theme.colors.textScoreHeader};
  }
`;

/** Two by two, and one below the other where two don't fit, also because the text is large. */
export const Choices = styled.section`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(9.5rem, 100%), 1fr));
  align-items: end;
  gap: ${({ theme }) => theme.spacing.md};

  && > div {
    margin: 0;
  }
  select {
    text-overflow: ellipsis;
  }

  ${mq.phone} {
    gap: ${({ theme }) => theme.spacing.sm};

    select {
      padding-inline: ${({ theme }) => theme.spacing.sm} 0;
    }
  }
`;

export const ExperimentalSwing = styled.div`
  label {
    display: flex;
    align-items: center;
    gap: ${({ theme }) => theme.spacing.sm};
    min-height: ${({ theme }) => theme.sizes.btnLg};
    color: ${({ theme }) => theme.colors.textBody};
    cursor: pointer;
  }

  input {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0;
    accent-color: ${({ theme }) => theme.colors.accentPrimary};
    cursor: pointer;
  }

  p {
    margin: 0;
    color: ${({ theme }) => theme.colors.textMuted};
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
